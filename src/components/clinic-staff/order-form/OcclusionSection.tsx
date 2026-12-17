'use client';

import { forwardRef } from 'react';
import { Select } from '@/components/ui/Select';
import { OcclusionInfo } from '@/types/order';
import {
  CollapsibleSubsection,
  FieldLabel,
  ToggleButtonGroup,
  ToggleOption,
} from '@/components/ui/form';

type OcclusionSectionProps = {
  oclusionDiseno?: OcclusionInfo;
  onChange: (value: OcclusionInfo | undefined) => void;
  errors?: {
    tipoOclusion?: string;
    espacioInteroclusalSuficiente?: string;
    solucionEspacioInsuficiente?: string;
  };
  hasErrors?: boolean;
  errorCount?: number;
};

type OcclusionType = 'normal' | 'clase_ii' | 'clase_iii' | 'bruxismo';
type SpaceOption = 'yes' | 'no';

const OCCLUSION_TYPE_OPTIONS: ToggleOption<OcclusionType>[] = [
  { value: 'normal', label: 'Normal', icon: 'check' },
  { value: 'clase_ii', label: 'Mordida Profunda', icon: 'arrowDown' },
  { value: 'clase_iii', label: 'Mordida Abierta', icon: 'arrowUp' },
  { value: 'bruxismo', label: 'Bruxismo', icon: 'zap' },
];

const SPACE_OPTIONS: ToggleOption<SpaceOption>[] = [
  { value: 'yes', label: 'Sí, Espacio Adecuado', icon: 'check' },
  { value: 'no', label: 'No, Espacio Limitado', icon: 'x' },
];

export const OcclusionSection = forwardRef<HTMLDivElement, OcclusionSectionProps>(
  ({ oclusionDiseno, onChange, errors }, ref) => {
    const handleFieldChange = (field: keyof OcclusionInfo, value: unknown) => {
      // If clearing a value, remove the field
      if (value === undefined) {
        const updated = { ...oclusionDiseno };
        delete updated[field];

        // If clearing tipoOclusion, clear all occlusion data
        if (field === 'tipoOclusion') {
          onChange(undefined);
          return;
        }

        // If clearing espacioInteroclusalSuficiente, also clear the solution
        if (field === 'espacioInteroclusalSuficiente') {
          delete updated.solucionEspacioInsuficiente;
          delete updated.contactoProximal;
          delete updated.contactoOclusal;
        }

        // If no fields left, clear the entire object
        if (Object.keys(updated).length === 0) {
          onChange(undefined);
          return;
        }

        onChange(updated as OcclusionInfo);
        return;
      }

      const updated = {
        ...oclusionDiseno,
        [field]: value,
      } as OcclusionInfo;

      // Clear solution field if space is sufficient
      if (field === 'espacioInteroclusalSuficiente' && value === true) {
        delete updated.solucionEspacioInsuficiente;
        delete updated.contactoProximal;
        delete updated.contactoOclusal;
      }

      // contactoProximal replaces the legacy field
      if (field === 'contactoProximal') {
        delete updated.solucionEspacioInsuficiente;
      }

      onChange(updated);
    };

    // Convert boolean to string for ToggleButtonGroup
    const spaceValue: SpaceOption | undefined =
      oclusionDiseno?.espacioInteroclusalSuficiente === true
        ? 'yes'
        : oclusionDiseno?.espacioInteroclusalSuficiente === false
          ? 'no'
          : undefined;

    return (
      <div ref={ref}>
        <CollapsibleSubsection icon="layers" title="Oclusión y Diseño">
          <div className="space-y-6">
            {/* Occlusion Type */}
            <div>
              <FieldLabel icon="layers" label="Tipo de Oclusión" />
              <ToggleButtonGroup
                options={OCCLUSION_TYPE_OPTIONS}
                value={oclusionDiseno?.tipoOclusion as OcclusionType | undefined}
                onChange={(value) => handleFieldChange('tipoOclusion', value)}
                allowDeselect
                className="mt-2"
              />
              {errors?.tipoOclusion && (
                <p className="mt-2 text-sm text-danger font-medium">{errors.tipoOclusion}</p>
              )}
            </div>

            {/* Interocclusal Space Available */}
            <div>
              <FieldLabel label="¿Espacio Interoclusal Disponible?" />
              <ToggleButtonGroup
                options={SPACE_OPTIONS}
                value={spaceValue}
                onChange={(value) =>
                  handleFieldChange(
                    'espacioInteroclusalSuficiente',
                    value === undefined ? undefined : value === 'yes'
                  )
                }
                allowDeselect
                className="mt-2"
              />
              {errors?.espacioInteroclusalSuficiente && (
                <p className="mt-2 text-sm text-danger font-medium">
                  {errors.espacioInteroclusalSuficiente}
                </p>
              )}
            </div>

            {/* Contact & Contour Preferences */}
            {oclusionDiseno?.espacioInteroclusalSuficiente === false && (
              <div className="rounded-lg border border-border bg-muted/30 p-4">
                <FieldLabel icon="settings" label="Preferencias de Contacto y Contorno" />
                <div className="grid grid-cols-2 gap-4">
                  <Select
                    label="Contacto Proximal"
                    value={
                      oclusionDiseno.contactoProximal ??
                      (oclusionDiseno.solucionEspacioInsuficiente === 'reduccion_oclusal'
                        ? 'ajustado'
                        : oclusionDiseno.solucionEspacioInsuficiente === 'aumento_vertical'
                          ? 'amplio'
                          : '')
                    }
                    onChange={(e) =>
                      handleFieldChange('contactoProximal', e.target.value || undefined)
                    }
                    error={errors?.solucionEspacioInsuficiente}
                  >
                    <option value="">Normal</option>
                    <option value="ajustado">Ajustado</option>
                    <option value="amplio">Amplio</option>
                  </Select>

                  <Select
                    label="Contacto Oclusal"
                    value={oclusionDiseno.contactoOclusal ?? ''}
                    onChange={(e) =>
                      handleFieldChange('contactoOclusal', e.target.value || undefined)
                    }
                  >
                    <option value="">Normal</option>
                    <option value="fuerte">Fuerte</option>
                    <option value="ligero">Ligero</option>
                  </Select>
                </div>
              </div>
            )}
          </div>
        </CollapsibleSubsection>
      </div>
    );
  }
);

OcclusionSection.displayName = 'OcclusionSection';
