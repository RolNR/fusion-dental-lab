'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Select } from '@/components/ui/Select';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Icons } from '@/components/ui/Icons';
import { Doctor } from '@/types/user';
import type { SpeechRecognition } from '@/types/speech-recognition';
import { loadDashboardAIData } from '@/lib/dashboardAIDataLoader';
import { OrderInfoSection } from './order-form/OrderInfoSection';
import { CaseTypeSection } from './order-form/CaseTypeSection';
import { OcclusionSection } from './order-form/OcclusionSection';
import { AnexosYMaterialesSection } from './order-form/AnexosYMaterialesSection';
import { OrderTicket } from './order-form/OrderTicket';
import { SubmissionTypeSection } from './order-form/SubmissionTypeSection';
import { OrderFormProps, OrderFormState } from './order-form/OrderForm.types';
import {
  fetchDoctors,
  saveOrder as saveOrderUtil,
  initializeFormState,
  parseAIPrompt,
  parseTeethNumbers,
  initializeTeethData,
  getValidSelectedTooth,
  uploadFilesToOrder,
} from './order-form/orderFormUtils';
import { AdditionalNotesSection } from './order-form/AdditionalNotesSection';
import { FileUploadProgressModal } from '@/components/orders/FileUploadProgressModal';
import { ValidationErrorSummary } from '@/components/orders/ValidationErrorSummary';
import {
  OrderValidationChecklist,
  ValidationAlert,
} from '@/components/orders/OrderValidationChecklist';
import {
  parseValidationError,
  groupErrorsBySection,
  ValidationErrorDetail,
  enrichErrorsWithToothNumbers,
} from '@/types/validation';
import { ToothData, BridgeDefinition } from '@/types/tooth';
import { OdontogramWizard } from './order-form/wizard';
import { AIPromptInput } from './order-form/AIPromptInput';
import { AIResultsSummary } from './order-form/AIResultsSummary';
import type { AISuggestion } from '@/types/ai-suggestions';
import { InitialToothStatesMap, getToothInitialState } from '@/types/initial-tooth-state';
import { useToast } from '@/contexts/ToastContext';
import { featureFlags } from '@/lib/featureFlags';
import { bridgesFromTeeth, findBridge } from '@/lib/bridgeTeeth';
import { DraftLimitNotice } from './order-form/DraftLimitNotice';
import { VALIDATION_UNAVAILABLE_ALERT } from '@/lib/validationUnavailable';

/**
 * Merges bridge material and colorInfo into individual teeth that belong to bridges.
 * This ensures that when teeth data is saved or displayed, bridge teeth have the
 * correct material/color from their parent bridge.
 */
function mergeTeethWithBridgeData(
  teethData: Map<string, ToothData>,
  bridges: BridgeDefinition[]
): ToothData[] {
  const teethArray = Array.from(teethData.values());

  return teethArray.map((tooth) => {
    // Check if this tooth belongs to a bridge
    if (tooth.tipoRestauracion === 'puente') {
      const bridge = findBridge(tooth.toothNumber, bridges);

      if (bridge) {
        // Merge bridge material and colorInfo into the tooth
        return {
          ...tooth,
          material: bridge.material || tooth.material,
          colorInfo: bridge.colorInfo || tooth.colorInfo,
        };
      }
    }
    return tooth;
  });
}

export function OrderForm({ initialData, orderId, role, onSuccess }: OrderFormProps) {
  const router = useRouter();
  const { addToast } = useToast();
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Map<string, ValidationErrorDetail[]>>(
    new Map()
  );
  const [showErrorSummary, setShowErrorSummary] = useState(false);
  const [teethWithErrors, setTeethWithErrors] = useState<Set<string>>(new Set());
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [isParsingAI, setIsParsingAI] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [showFullForm, setShowFullForm] = useState(!!orderId || !featureFlags.enableAIOrderPrompt); // Without the AI prompt there is nothing to do first: show the form
  const [showMobileTicket, setShowMobileTicket] = useState(false);

  // Refs for scrolling to sections
  const sectionRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Speech recognition state
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const shouldRestartRef = useRef(false);

  const [formData, setFormData] = useState(initializeFormState(initialData));

  // Per-tooth configuration state
  const [selectedToothNumber, setSelectedToothNumber] = useState<string | null>(null);
  const [teethData, setTeethData] = useState<Map<string, ToothData>>(
    () => new Map((initialData?.teeth ?? []).map((tooth) => [tooth.toothNumber, tooth]))
  );
  const [teethNumbers, setTeethNumbers] = useState<string[]>([]); // All teeth in the order
  const [selectedForConfig, setSelectedForConfig] = useState<string[]>([]); // Teeth currently selected for bulk config
  const [bridges, setBridges] = useState<BridgeDefinition[]>(() =>
    bridgesFromTeeth(initialData?.teeth ?? [], initialData?.initialToothStates ?? {})
  );
  // Id of an order created in this form, so a retry updates it instead of creating another
  const createdOrderIdRef = useRef<string | null>(null);
  const [odontogramInitialStep, setOdontogramInitialStep] = useState<1 | 2>(1); // Start on Step 2 when AI fills teeth

  // AI suggestions state
  const [aiSuggestions, setAiSuggestions] = useState<AISuggestion[]>([]);

  // Iterative AI prompt state
  const [accumulatedAIValues, setAccumulatedAIValues] = useState<Record<string, unknown> | null>(
    null
  );
  const [accumulatedAISuggestions, setAccumulatedAISuggestions] = useState<AISuggestion[]>([]);
  const [aiPromptHistory, setAiPromptHistory] = useState<string[]>([]);
  const [showAISummary, setShowAISummary] = useState(false);

  // File upload state (max 3 per category)
  const [upperFiles, setUpperFiles] = useState<File[]>([]);
  const [lowerFiles, setLowerFiles] = useState<File[]>([]);
  const [biteFiles, setBiteFiles] = useState<File[]>([]);
  const [photographFiles, setPhotographFiles] = useState<File[]>([]);
  const [otherFiles, setOtherFiles] = useState<File[]>([]);

  // File upload progress state
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({
    uploadedCount: 0,
    totalCount: 0,
    currentFileName: '',
    currentProgress: 0,
  });

  // AI validation checklist state
  const [showValidationChecklist, setShowValidationChecklist] = useState(false);
  const [validationAlerts, setValidationAlerts] = useState<ValidationAlert[]>([]);
  const [isValidating, setIsValidating] = useState(false);

  // Fetch doctors list if assistant (needs to select which doctor the order is for)
  useEffect(() => {
    if (role === 'assistant') {
      fetchDoctors().then((doctors) => {
        setDoctors(doctors);
        // Set first doctor as default if creating new order
        if (!orderId && doctors.length > 0) {
          setFormData((prev) => ({ ...prev, doctorId: doctors[0].id }));
        }
      });
    }
  }, [role, orderId]);

  // Parse teethNumbers and manage tooth selection
  useEffect(() => {
    const parsed = parseTeethNumbers(formData.teethNumbers);
    setTeethNumbers(parsed);
    const newTeethData = initializeTeethData(parsed, Array.from(teethData.values()));
    setTeethData(newTeethData);
    setSelectedToothNumber((prev) => getValidSelectedTooth(prev, newTeethData));
  }, [formData.teethNumbers]);

  // Restart recognition after a result (for non-continuous mode)
  const restartRecognition = useCallback(() => {
    if (shouldRestartRef.current && recognitionRef.current) {
      try {
        recognitionRef.current.start();
      } catch (error) {
        // Recognition might already be running, ignore
        console.debug('Recognition restart skipped:', error);
      }
    }
  }, []);

  // Initialize speech recognition
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;

      if (SpeechRecognitionAPI) {
        setSpeechSupported(true);
        const recognition = new SpeechRecognitionAPI();
        // Use non-continuous mode to avoid Samsung duplicate issues
        // Recognition will auto-restart after each result
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = 'es-ES';

        recognition.onresult = (event) => {
          // Get the latest result
          const result = event.results[event.results.length - 1];
          const transcript = result[0].transcript.trim();

          if (result.isFinal && transcript) {
            // Final result - append to the prompt
            setFormData((prev) => ({
              ...prev,
              aiPrompt: prev.aiPrompt ? prev.aiPrompt + ' ' + transcript : transcript,
            }));
          }
        };

        recognition.onerror = (event) => {
          // Ignore no-speech errors when in listening mode (will auto-restart)
          if (event.error === 'no-speech') {
            return;
          }
          console.error('Speech recognition error:', event.error);
          shouldRestartRef.current = false;
          setIsListening(false);
          if (event.error === 'not-allowed') {
            setAiError(
              'Permiso de micrófono denegado. Por favor, habilita el micrófono en la configuración del navegador.'
            );
          }
        };

        recognition.onend = () => {
          // Auto-restart if user hasn't stopped listening
          if (shouldRestartRef.current) {
            // Small delay before restart to prevent rapid cycling
            setTimeout(restartRecognition, 100);
          } else {
            setIsListening(false);
          }
        };

        recognitionRef.current = recognition;
      }
    }

    return () => {
      shouldRestartRef.current = false;
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, [restartRecognition]);

  // Load dashboard AI data on mount
  useEffect(() => {
    const dashboardData = loadDashboardAIData();
    if (dashboardData) {
      // Update form data
      setFormData((prev) => ({
        ...prev,
        ...dashboardData.formData,
      }));

      // Update teeth data
      if (dashboardData.teethData.size > 0) {
        setTeethData(dashboardData.teethData);
        setTeethNumbers(dashboardData.teethNumbers);

        if (dashboardData.selectedToothNumber) {
          setSelectedToothNumber(dashboardData.selectedToothNumber);
        }

        // Derive initialToothStates for implant teeth
        const implantStates: Record<string, 'IMPLANTE'> = {};
        for (const [toothNumber, tooth] of dashboardData.teethData) {
          if (tooth.trabajoSobreImplante) {
            implantStates[toothNumber] = 'IMPLANTE';
          }
        }
        if (Object.keys(implantStates).length > 0) {
          setFormData((prev) => ({
            ...prev,
            initialToothStates: { ...prev.initialToothStates, ...implantStates },
          }));
        }

        // Auto-advance wizard to Step 2 since AI already assigned work
        const hasWorkAssigned = Array.from(dashboardData.teethData.values()).some(
          (t) => t.tipoRestauracion
        );
        if (hasWorkAssigned) {
          setOdontogramInitialStep(2);
        }
      }

      // Load AI suggestions
      if (dashboardData.suggestions && dashboardData.suggestions.length > 0) {
        setAiSuggestions(dashboardData.suggestions);
      }

      // Show full form and review modal
      if (dashboardData.shouldShowFullForm) {
        setShowFullForm(true);
      }

      if (dashboardData.shouldShowReviewModal) {
        // Ticket is now always visible when showFullForm is true. On mobile,
        // surface it in the drawer so the user sees the summary immediately.
        setTimeout(() => {
          setShowMobileTicket(true);
        }, 100);
      }
    }
  }, []);

  const handleToggleSpeechRecognition = () => {
    if (!recognitionRef.current) return;

    if (isListening) {
      shouldRestartRef.current = false;
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        shouldRestartRef.current = true;
        recognitionRef.current.start();
        setIsListening(true);
        setAiError(null);
      } catch (error) {
        console.error('Error starting speech recognition:', error);
        shouldRestartRef.current = false;
        setAiError('Error al iniciar el reconocimiento de voz');
      }
    }
  };

  // Handle adding/removing teeth from the odontogram (X button removes from order)
  const handleToothRemove = (toothNumber: string) => {
    // Remove from order
    setTeethNumbers((prev) => prev.filter((t) => t !== toothNumber));

    // Remove from teethData
    setTeethData((prevData) => {
      const newData = new Map(prevData);
      newData.delete(toothNumber);
      return newData;
    });

    // Remove from selectedForConfig
    setSelectedForConfig((prev) => prev.filter((t) => t !== toothNumber));

    // Update formData.teethNumbers string
    setFormData((prev) => ({
      ...prev,
      teethNumbers: teethNumbers
        .filter((t) => t !== toothNumber)
        .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
        .join(', '),
    }));
  };

  // Handle clicking on a tooth in the odontogram
  const handleToothToggle = (toothNumber: string) => {
    // Check if tooth is AUSENTE - cannot select missing teeth
    const initialState = getToothInitialState(formData.initialToothStates, toothNumber);
    if (initialState === 'AUSENTE') {
      return; // Cannot select missing teeth
    }

    // Check if tooth is PILAR - auto-set trabajoSobreImplante
    const isPilar = initialState === 'PILAR';

    const isInOrder = teethNumbers.includes(toothNumber);
    const isInSelection = selectedForConfig.includes(toothNumber);

    if (isInOrder) {
      // Tooth is already in order
      if (isInSelection) {
        // Tooth is in current selection - switch to individual mode (select only this tooth)
        setSelectedForConfig([toothNumber]);
      } else {
        // Tooth is in order but not in selection - add to selection
        setSelectedForConfig((prev) =>
          [...prev, toothNumber].sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
        );
      }
    } else {
      // Add tooth to order AND selection
      const newTeethNumbers = [...teethNumbers, toothNumber].sort(
        (a, b) => parseInt(a, 10) - parseInt(b, 10)
      );
      setTeethNumbers(newTeethNumbers);

      // Add to selection
      setSelectedForConfig((prev) =>
        [...prev, toothNumber].sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
      );

      // Initialize ToothData with default values
      // Auto-set trabajoSobreImplante: true for PILAR teeth
      setTeethData((prevData) => {
        const newData = new Map(prevData);
        newData.set(toothNumber, {
          toothNumber,
          trabajoSobreImplante: isPilar ? true : undefined,
        });
        return newData;
      });

      // Update formData.teethNumbers string
      setFormData((prev) => ({
        ...prev,
        teethNumbers: newTeethNumbers.join(', '),
      }));
    }
  };

  // Handle selecting only one tooth for individual configuration (double-click)
  const handleToothSelectIndividual = (toothNumber: string) => {
    // Check if tooth is AUSENTE
    const initialState = getToothInitialState(formData.initialToothStates, toothNumber);
    if (initialState === 'AUSENTE') {
      return;
    }

    const isPilar = initialState === 'PILAR';
    const isInOrder = teethNumbers.includes(toothNumber);

    if (!isInOrder) {
      // Add to order first
      const newTeethNumbers = [...teethNumbers, toothNumber].sort(
        (a, b) => parseInt(a, 10) - parseInt(b, 10)
      );
      setTeethNumbers(newTeethNumbers);

      // Initialize ToothData
      setTeethData((prevData) => {
        const newData = new Map(prevData);
        newData.set(toothNumber, {
          toothNumber,
          trabajoSobreImplante: isPilar ? true : undefined,
        });
        return newData;
      });

      // Update formData.teethNumbers string
      setFormData((prev) => ({
        ...prev,
        teethNumbers: newTeethNumbers.join(', '),
      }));
    }

    // Select only this tooth for configuration
    setSelectedForConfig([toothNumber]);
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSaveOrder(false);
  };

  // Compute pre-submission validation errors
  // Check if any tooth has implant work (either marked in Step 1 or assigned in Step 2)
  const hasImplant = useMemo(() => {
    // Check teethData for trabajoSobreImplante (work assigned to implant)
    const hasImplantWork = Array.from(teethData.values()).some(
      (tooth) => tooth.trabajoSobreImplante
    );

    // Check initialToothStates for teeth marked as IMPLANTE in Step 1
    const hasImplantState = formData.initialToothStates
      ? Object.values(formData.initialToothStates).some((state) => state === 'IMPLANTE')
      : false;

    return hasImplantWork || hasImplantState;
  }, [teethData, formData.initialToothStates]);

  // Validate order with AI before submission
  const validateOrderWithAI = async (): Promise<ValidationAlert[]> => {
    try {
      const teethArray = mergeTeethWithBridgeData(teethData, bridges);

      const dataToValidate = {
        ...formData,
        teeth: teethArray,
        hasUpperFile: upperFiles.length > 0,
        hasLowerFile: lowerFiles.length > 0,
        hasBiteFile: biteFiles.length > 0,
      };

      const response = await fetch('/api/orders/validate-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataToValidate),
      });

      if (!response.ok) {
        console.error('Validation request failed');
        return [VALIDATION_UNAVAILABLE_ALERT];
      }

      const result = await response.json();
      return result.data?.alerts || [];
    } catch (error) {
      console.error('Error validating order:', error);
      return [VALIDATION_UNAVAILABLE_ALERT];
    }
  };

  const handleSubmitForReview = async () => {
    // Called by the OrderTicket's primary button. The ticket already surfaces
    // field-level validation live, so we skip the old pre-submit check and go
    // straight to the optional AI validation step before submitting.
    const isAIValidationEnabled = process.env.NEXT_PUBLIC_ENABLE_ORDER_AI_VALIDATION !== 'false';

    if (!isAIValidationEnabled) {
      await handleSaveOrder(true, true);
      return;
    }

    setIsValidating(true);
    try {
      const alerts = await validateOrderWithAI();
      setValidationAlerts(alerts);

      if (alerts.length > 0) {
        // Show validation checklist if there are alerts
        setShowValidationChecklist(true);
      } else {
        // No alerts, submit immediately
        await handleSaveOrder(true, true);
      }
    } catch (error) {
      // If validation fails, still try to submit
      console.error('Validation error:', error);
      await handleSaveOrder(true, true);
    } finally {
      setIsValidating(false);
    }
  };

  const handleValidationContinue = async () => {
    // User acknowledged alerts and wants to continue → submit now
    setShowValidationChecklist(false);
    await handleSaveOrder(true, true);
  };

  const handleValidationGoBack = () => {
    // User wants to go back and fix issues
    setShowValidationChecklist(false);
  };

  const handleSaveAsDraft = async () => {
    // Called by the OrderTicket's "Guardar Borrador" button
    await handleSaveOrder(false, false); // false = don't submit, false = redirect to list
  };

  const handleSaveOrder = async (submitForReview: boolean, redirectToDetail = false) => {
    setError(null);
    setValidationErrors(new Map());
    setShowErrorSummary(false);
    // Set appropriate loading state
    if (submitForReview) {
      setIsLoading(true);
    } else {
      setIsSavingDraft(true);
    }

    try {
      // Convert teethData Map to array, merging bridge data
      const teethArray = mergeTeethWithBridgeData(teethData, bridges);

      // Merge teeth array into formData
      const dataToSave = {
        ...formData,
        // An existing order needs the empty list too, to remove its teeth
        teeth:
          teethArray.length > 0 || orderId || createdOrderIdRef.current ? teethArray : undefined,
      };

      const result = await saveOrderUtil(
        orderId ?? createdOrderIdRef.current ?? undefined,
        role,
        dataToSave,
        submitForReview,
        (id) => {
          createdOrderIdRef.current = id;
        }
      );

      // If creating a new order, upload files
      if (result) {
        const hasFiles =
          upperFiles.length > 0 ||
          lowerFiles.length > 0 ||
          biteFiles.length > 0 ||
          photographFiles.length > 0 ||
          otherFiles.length > 0;

        if (hasFiles) {
          try {
            setIsUploadingFiles(true);
            await uploadFilesToOrder(
              result.id,
              upperFiles,
              lowerFiles,
              biteFiles,
              photographFiles,
              otherFiles,
              (uploadedCount, totalCount, currentFileName, currentProgress) => {
                setUploadProgress({
                  uploadedCount,
                  totalCount,
                  currentFileName,
                  currentProgress,
                });
              }
            );
            setIsUploadingFiles(false);
          } catch (uploadErr) {
            console.error('Error uploading files:', uploadErr);
            setIsUploadingFiles(false);
            // The order is already saved: tell the doctor which files are missing
            addToast(
              `La orden se guardó, pero faltan archivos. ${uploadErr instanceof Error ? uploadErr.message : ''}`,
              'error'
            );
          }
        }

        // Redirect to detail page if requested
        // Edits go back to the list, as before
        if (redirectToDetail && !orderId) {
          router.push(`/${role}/orders/${result.id}`);
        } else if (onSuccess) {
          onSuccess();
        } else {
          router.push(`/${role}/orders`);
          router.refresh();
        }
      }
    } catch (err) {
      if (!(err instanceof Error)) {
        setError('Error desconocido');
        return;
      }

      // A draft that was not saved must always say so
      if (!submitForReview) {
        const validationError = parseValidationError(err);
        if (validationError) {
          const reasons = validationError.details.map((detail) => detail.message).join(', ');
          setError(`No se guardó el borrador: ${reasons}`);
          addToast(`No se guardó el borrador: ${reasons}`, 'error');
          return;
        }
        // Show toast for draft limit errors
        if (err.message.includes('límite de')) {
          addToast(err.message, 'error');
          return;
        }
        // Show non-validation errors (e.g., network errors)
        setError(err.message);
        return;
      }

      // When submitting for review, show all validation errors
      // Check if it's a file validation error (client-side)
      if (err.message.includes('archivos STL/PLY obligatorios')) {
        const grouped = new Map();
        grouped.set('digitalScan', [
          {
            field: 'isDigitalScan',
            message: err.message,
          },
        ]);
        setValidationErrors(grouped);
        setShowErrorSummary(true);
        setError('Hay errores en el formulario');

        setTimeout(() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 100);
        return;
      }

      // Check if it's a validation error with details
      const validationError = parseValidationError(err);

      if (validationError) {
        // Enrich errors with tooth numbers from teethData
        const teethArray = Array.from(teethData.values());
        const enrichedDetails = enrichErrorsWithToothNumbers(validationError.details, teethArray);

        // Extract teeth with errors
        const errorsSet = new Set<string>();
        enrichedDetails.forEach((detail) => {
          if (detail.toothNumber) {
            errorsSet.add(detail.toothNumber);
          }
        });
        setTeethWithErrors(errorsSet);

        const grouped = groupErrorsBySection(enrichedDetails);
        setValidationErrors(grouped);
        setShowErrorSummary(true);
        setError(validationError.message);

        // Scroll to top to show the validation error summary
        setTimeout(() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 100);
      } else {
        setError(err.message);
      }
    } finally {
      setIsLoading(false);
      setIsSavingDraft(false);
    }
  };

  const scrollToSection = (sectionId: string) => {
    const element = sectionRefs.current.get(sectionId);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // Add a small offset for better visibility
      setTimeout(() => {
        window.scrollBy({ top: -100, behavior: 'smooth' });
      }, 300);
    }
  };

  const registerSectionRef = (sectionId: string, element: HTMLDivElement | null) => {
    if (element) {
      sectionRefs.current.set(sectionId, element);
    } else {
      sectionRefs.current.delete(sectionId);
    }
  };

  const getSectionErrorInfo = (sectionId: string) => {
    const errors = validationErrors.get(sectionId);
    const info = {
      hasErrors: !!errors && errors.length > 0,
      errorCount: errors?.length || 0,
    };
    return info;
  };

  const handleParseAIPrompt = async () => {
    if (!formData.aiPrompt || formData.aiPrompt.trim().length === 0) {
      setAiError('Por favor escribe una descripción de la orden');
      return;
    }

    setAiError(null);
    setIsParsingAI(true);

    try {
      const { confirmedValues, suggestions } = await parseAIPrompt(formData.aiPrompt);

      // Store raw accumulated values for iterative flow
      setAccumulatedAIValues(confirmedValues as Record<string, unknown>);
      setAccumulatedAISuggestions(suggestions);
      setAiPromptHistory([formData.aiPrompt]);
      setShowAISummary(true);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error al procesar con IA');
      // Show full form even on error so user can manually fill it
      setShowFullForm(true);
    } finally {
      setIsParsingAI(false);
    }
  };

  // Follow-up AI prompt handler (iterative)
  const handleAIFollowUp = async (followUpPrompt: string) => {
    if (!accumulatedAIValues) return;

    setAiError(null);
    setIsParsingAI(true);

    try {
      const { confirmedValues, suggestions } = await parseAIPrompt(followUpPrompt, {
        previousValues: accumulatedAIValues,
        promptHistory: aiPromptHistory,
      });

      setAccumulatedAIValues(confirmedValues as Record<string, unknown>);
      setAccumulatedAISuggestions(suggestions);
      setAiPromptHistory((prev) => [...prev, followUpPrompt]);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Error al procesar con IA');
      // Keep previous accumulated values intact
    } finally {
      setIsParsingAI(false);
    }
  };

  // Apply accumulated AI values to the form
  const handleApplyAIValues = () => {
    if (!accumulatedAIValues) return;

    const parsedData = accumulatedAIValues as Partial<OrderFormState> & { teeth?: ToothData[] };
    const { teeth, ...otherData } = parsedData;

    // Auto-fill form fields with parsed data (excluding teeth)
    setFormData((prev) => ({
      ...prev,
      ...otherData,
      patientName: (otherData.patientName as string) || prev.patientName,
      doctorId: prev.doctorId, // Don't override doctor selection
    }));

    // If teeth array exists, convert it to Map and update teethData
    if (teeth && Array.isArray(teeth) && teeth.length > 0) {
      const teethMap = new Map<string, ToothData>();
      const toothNumbersArray: string[] = [];

      teeth.forEach((tooth: ToothData) => {
        if (tooth.toothNumber) {
          teethMap.set(tooth.toothNumber, tooth);
          toothNumbersArray.push(tooth.toothNumber);
        }
      });

      setTeethData(teethMap);
      setTeethNumbers(toothNumbersArray);

      if (!selectedToothNumber && toothNumbersArray.length > 0) {
        setSelectedToothNumber(toothNumbersArray[0]);
      }

      const toothNumbers = toothNumbersArray.join(', ');

      // Derive initialToothStates for implant teeth
      const implantStates: Record<string, 'IMPLANTE'> = {};
      for (const [toothNumber, tooth] of teethMap) {
        if (tooth.trabajoSobreImplante) {
          implantStates[toothNumber] = 'IMPLANTE';
        }
      }

      setFormData((prev) => ({
        ...prev,
        teethNumbers: toothNumbers,
        ...(Object.keys(implantStates).length > 0 && {
          initialToothStates: { ...prev.initialToothStates, ...implantStates },
        }),
      }));

      // Auto-advance wizard to Step 2 since AI already assigned work
      const hasWorkAssigned = Array.from(teethMap.values()).some((t) => t.tipoRestauracion);
      if (hasWorkAssigned) {
        setOdontogramInitialStep(2);
      }
    }

    // Store AI suggestions
    setAiSuggestions(accumulatedAISuggestions);

    // Reset iterative state
    setShowAISummary(false);
    setAccumulatedAIValues(null);
    setAccumulatedAISuggestions([]);
    setAiPromptHistory([]);

    // Show the full form; ticket becomes visible automatically.
    setShowFullForm(true);
    setShowMobileTicket(true);
  };

  // Reset AI iteration and go back to initial prompt
  const handleAIStartOver = () => {
    setAccumulatedAIValues(null);
    setAccumulatedAISuggestions([]);
    setAiPromptHistory([]);
    setShowAISummary(false);
    setAiError(null);
    setFormData((prev) => ({ ...prev, aiPrompt: '' }));
  };

  const handleApplySuggestion = (suggestion: AISuggestion) => {
    if (suggestion.category === 'order') {
      // Apply suggestion to order-level field (handles nested paths like "colorInfo.shadeType")
      setFormData((prev) => {
        const fieldPath = suggestion.field.split('.');

        if (fieldPath.length === 1) {
          // Simple field (e.g., "isDigitalScan")
          return {
            ...prev,
            [suggestion.field]: suggestion.value,
          };
        } else {
          // Nested field (e.g., "colorInfo.shadeType")
          const result = { ...prev };
          let current: Record<string, unknown> = result;

          // Navigate to the nested object, creating it if needed
          for (let i = 0; i < fieldPath.length - 1; i++) {
            const key = fieldPath[i];
            if (!current[key] || typeof current[key] !== 'object') {
              current[key] = {};
            }
            current[key] = { ...(current[key] as Record<string, unknown>) };
            current = current[key] as Record<string, unknown>;
          }

          // Set the final value
          current[fieldPath[fieldPath.length - 1]] = suggestion.value;
          return result as OrderFormState;
        }
      });
    } else if (suggestion.category === 'tooth' && suggestion.toothNumber) {
      // Check if the tooth exists in teethNumbers
      if (!teethNumbers.includes(suggestion.toothNumber)) {
        // TODO: Add toast notification warning
        console.warn(`Primero selecciona el diente ${suggestion.toothNumber}`);
        return;
      }

      // Apply suggestion to tooth-specific field (handles nested paths)
      setTeethData((prev) => {
        const newData = new Map(prev);
        const toothData = newData.get(suggestion.toothNumber!) || {
          toothNumber: suggestion.toothNumber!,
        };

        const fieldPath = suggestion.field.split('.');

        if (fieldPath.length === 1) {
          // Simple field
          newData.set(suggestion.toothNumber!, {
            ...toothData,
            [suggestion.field]: suggestion.value,
          });
        } else {
          // Nested field (e.g., "colorInfo.shadeType")
          const updatedTooth = { ...toothData };
          let current: Record<string, unknown> = updatedTooth;

          for (let i = 0; i < fieldPath.length - 1; i++) {
            const key = fieldPath[i];
            if (!current[key] || typeof current[key] !== 'object') {
              current[key] = {};
            }
            current[key] = { ...(current[key] as Record<string, unknown>) };
            current = current[key] as Record<string, unknown>;
          }

          current[fieldPath[fieldPath.length - 1]] = suggestion.value;
          newData.set(suggestion.toothNumber!, updatedTooth as ToothData);
        }

        return newData;
      });
    }

    // Remove applied suggestion from the list
    setAiSuggestions((prev) => prev.filter((s) => s !== suggestion));

    // Log success (TODO: Add toast notification)
    console.log(`Campo "${suggestion.label}" actualizado con valor:`, suggestion.value);
  };

  const isEditingDraft = !!(orderId && initialData?.status === 'DRAFT');
  const isEditingNeedsInfo = !!(orderId && initialData?.status === 'NEEDS_INFO');
  const canSubmit = !orderId || isEditingDraft || isEditingNeedsInfo;

  // Hide most sections when case type is "garantia" (warranty)
  const isGarantia = formData.tipoCaso === 'garantia';

  // Build the merged teeth array once per render so the ticket and any
  // child components can read a consistent snapshot of per-tooth state.
  const mergedTeeth = mergeTeethWithBridgeData(teethData, bridges);

  const ticketProps = {
    formData: { ...formData, teeth: mergedTeeth },
    upperFiles,
    lowerFiles,
    biteFiles,
    photographFiles,
    onScrollToSection: (sectionId: string) => {
      setShowMobileTicket(false);
      scrollToSection(sectionId);
    },
    onSubmit: handleSubmitForReview,
    onSaveDraft: handleSaveAsDraft,
    onCancel: () => router.back(),
    isSubmitting: isLoading,
    isSavingDraft,
    isValidating,
    canSubmit,
    orderId,
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleSaveAsDraft();
      }}
      className={showFullForm ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6' : undefined}
    >
      <div className="space-y-4 sm:space-y-6">
        {!orderId && role === 'doctor' && <DraftLimitNotice />}

        {/* Validation Error Summary */}
        {showErrorSummary && validationErrors.size > 0 && (
          <ValidationErrorSummary
            errorsBySection={validationErrors}
            onSectionClick={scrollToSection}
            onToothClick={(toothNumber) => {
              // Select the tooth in the odontogram
              setSelectedToothNumber(toothNumber);
            }}
            onDismiss={() => setShowErrorSummary(false)}
          />
        )}

        {/* Generic Error (fallback for non-validation errors) */}
        {error && !showErrorSummary && (
          <div className="rounded-lg bg-danger/10 p-3 sm:p-4 text-sm sm:text-base text-danger">
            {error}
          </div>
        )}

        {showFullForm && role === 'assistant' && (
          <div>
            <Select
              label="Doctor"
              id="doctorId"
              value={formData.doctorId}
              onChange={(e) => setFormData((prev) => ({ ...prev, doctorId: e.target.value }))}
              required
              disabled={isLoading || !!orderId || doctors.length === 0}
            >
              <option value="">Seleccionar doctor</option>
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.name} ({doctor.email})
                </option>
              ))}
            </Select>
            {doctors.length === 0 && (
              <p className="mt-2 text-sm text-warning">
                No tienes doctores asignados. Contacta al administrador de la clínica para que te
                asigne doctores.
              </p>
            )}
          </div>
        )}

        {/* AI Prompt - Highlighted Section */}
        {!featureFlags.enableAIOrderPrompt ? null : showAISummary && accumulatedAIValues ? (
          <>
            <AIResultsSummary
              confirmedValues={accumulatedAIValues}
              suggestions={accumulatedAISuggestions}
              onFollowUp={handleAIFollowUp}
              onApply={handleApplyAIValues}
              onStartOver={handleAIStartOver}
              isProcessing={isParsingAI}
              speechSupported={speechSupported}
              isListening={isListening}
              onToggleSpeechRecognition={handleToggleSpeechRecognition}
            />
            {aiError && <p className="mt-2 text-sm text-danger font-medium">{aiError}</p>}
          </>
        ) : (
          <AIPromptInput
            value={formData.aiPrompt}
            onChange={(value) => setFormData((prev) => ({ ...prev, aiPrompt: value }))}
            onParse={handleParseAIPrompt}
            isParsingAI={isParsingAI}
            isLoading={isLoading}
            aiError={aiError}
            speechSupported={speechSupported}
            isListening={isListening}
            onToggleSpeechRecognition={handleToggleSpeechRecognition}
            showFullForm={showFullForm}
            onShowFullForm={() => setShowFullForm(true)}
          />
        )}

        {/* Show full form only after AI processing or when editing */}
        {showFullForm && (
          <>
            {/* 1. Case Type Section */}
            <CaseTypeSection
              ref={(el) => registerSectionRef('caseType', el)}
              tipoCaso={formData.tipoCaso ?? undefined}
              motivoGarantia={formData.motivoGarantia}
              onChange={(updates) => setFormData((prev) => ({ ...prev, ...updates }))}
              hasErrors={getSectionErrorInfo('caseType').hasErrors}
              errorCount={getSectionErrorInfo('caseType').errorCount}
            />

            {/* 2. Patient Info Section */}
            <OrderInfoSection
              ref={(el) => registerSectionRef('patient', el)}
              patientName={formData.patientName}
              fechaEntregaDeseada={formData.fechaEntregaDeseada}
              onChange={(field, value) => setFormData((prev) => ({ ...prev, [field]: value }))}
              disabled={isLoading}
              hasErrors={getSectionErrorInfo('patient').hasErrors}
              errorCount={getSectionErrorInfo('patient').errorCount}
            />

            {/* Sections hidden when case type is "garantia" (warranty) */}
            {!isGarantia && (
              <>
                {/* 3. Tooth Configuration Section (Odontogram Wizard - 2 steps) */}
                <div id="teeth-section" ref={(el) => registerSectionRef('teeth', el)}>
                  <OdontogramWizard
                    initialStates={formData.initialToothStates}
                    teethData={teethData}
                    bridges={bridges}
                    onInitialStatesChange={(states) =>
                      setFormData((prev) => ({ ...prev, initialToothStates: states }))
                    }
                    onTeethDataChange={(data) => setTeethData(data)}
                    onBridgesChange={setBridges}
                    onTeethInOrderChange={setTeethNumbers}
                    disabled={isLoading}
                    initialStep={odontogramInitialStep}
                  />
                </div>

                {/* 4. Occlusion Section */}
                <OcclusionSection
                  ref={(el) => registerSectionRef('occlusion', el)}
                  oclusionDiseno={formData.oclusionDiseno}
                  onChange={(value) => setFormData((prev) => ({ ...prev, oclusionDiseno: value }))}
                  hasErrors={getSectionErrorInfo('occlusion').hasErrors}
                  errorCount={getSectionErrorInfo('occlusion').errorCount}
                />

                {/* 5. Anexos y Materiales Enviados (Materiales / Escaneos / Fotografías) */}
                <div ref={(el) => registerSectionRef('anexos', el)}>
                  <AnexosYMaterialesSection
                    materialSent={formData.materialSent}
                    onMaterialSentChange={(value) =>
                      setFormData((prev) => ({ ...prev, materialSent: value }))
                    }
                    isDigitalScan={formData.isDigitalScan}
                    escanerUtilizado={formData.escanerUtilizado ?? undefined}
                    otroEscaner={formData.otroEscaner}
                    upperFiles={upperFiles}
                    lowerFiles={lowerFiles}
                    biteFiles={biteFiles}
                    onUpperFilesChange={setUpperFiles}
                    onLowerFilesChange={setLowerFiles}
                    onBiteFilesChange={setBiteFiles}
                    onDigitalScanChange={(updates) =>
                      setFormData((prev) => ({ ...prev, ...updates }))
                    }
                    photographFiles={photographFiles}
                    onPhotographFilesChange={setPhotographFiles}
                    disabled={isLoading}
                  />
                </div>

                {/* 8. Submission Type Section */}
                <SubmissionTypeSection
                  ref={(el) => registerSectionRef('submission', el)}
                  submissionType={formData.submissionType ?? undefined}
                  articulatedBy={formData.articulatedBy ?? undefined}
                  onChange={(field, value) => setFormData((prev) => ({ ...prev, [field]: value }))}
                  hasErrors={getSectionErrorInfo('submission').hasErrors}
                  errorCount={getSectionErrorInfo('submission').errorCount}
                  hasImplant={hasImplant}
                />
              </>
            )}

            <AdditionalNotesSection
              ref={(el) => registerSectionRef('notes', el)}
              additionalNotes={formData.notes}
              onChange={(value) => setFormData((prev) => ({ ...prev, notes: value }))}
              hasErrors={getSectionErrorInfo('notes').hasErrors}
              errorCount={getSectionErrorInfo('notes').errorCount}
            />

            {/* Urgent Order Checkbox - hidden for warranty cases */}
            {!isGarantia && (
              <div className="rounded-lg border border-warning/30 bg-warning/5 p-4">
                <div className="flex items-start gap-3">
                  <Icons.zap className="h-5 w-5 text-warning shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <Checkbox
                      id="isUrgent"
                      label="Orden Urgente"
                      checked={formData.isUrgent || false}
                      onChange={(e) =>
                        setFormData((prev) => ({ ...prev, isUrgent: e.target.checked }))
                      }
                      disabled={isLoading}
                    />
                    <p className="text-sm text-warning/80 mt-2 ml-6">
                      Las órdenes urgentes tienen un recargo del 30% sobre el precio base.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Desktop ticket sidebar */}
      {showFullForm && (
        <div className="hidden lg:block">
          <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto">
            <OrderTicket {...ticketProps} />
          </div>
        </div>
      )}

      {/* Mobile floating receipt button */}
      {showFullForm && (
        <button
          type="button"
          onClick={() => setShowMobileTicket(true)}
          className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 lg:hidden"
          aria-label="Ver resumen de orden"
        >
          <Icons.clipboardList className="h-6 w-6" />
        </button>
      )}

      {/* Mobile ticket drawer */}
      {showFullForm && showMobileTicket && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-black/50 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowMobileTicket(false);
            }
          }}
        >
          <div className="relative mt-auto max-h-[90vh] overflow-y-auto rounded-t-2xl bg-background p-4 pt-2 shadow-2xl">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowMobileTicket(false)}
              aria-label="Cerrar"
              className="!absolute !right-3 !top-3 !z-10 !p-1"
            >
              <Icons.x className="h-5 w-5" />
            </Button>
            <OrderTicket {...ticketProps} flush />
          </div>
        </div>
      )}

      {/* AI Validation Checklist */}
      {showValidationChecklist && (
        <OrderValidationChecklist
          alerts={validationAlerts}
          onContinue={handleValidationContinue}
          onGoBack={handleValidationGoBack}
        />
      )}

      {/* File Upload Progress Modal */}
      {isUploadingFiles && (
        <FileUploadProgressModal
          uploadedCount={uploadProgress.uploadedCount}
          totalCount={uploadProgress.totalCount}
          currentFileName={uploadProgress.currentFileName}
          overallProgress={
            uploadProgress.totalCount > 0
              ? (uploadProgress.uploadedCount / uploadProgress.totalCount) * 100 +
                uploadProgress.currentProgress / uploadProgress.totalCount
              : 0
          }
        />
      )}
    </form>
  );
}
