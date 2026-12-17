import { withAuth } from 'next-auth/middleware';
import { NextResponse } from 'next/server';
// Type only: a runtime import would pull the whole Prisma client into the middleware bundle
import type { Role } from '@prisma/client';

export default withAuth(
  function middleware(req) {
    const token = req.nextauth.token;
    const path = req.nextUrl.pathname;

    // Role-based access control
    if (path.startsWith('/lab-admin') && token?.role !== ('LAB_ADMIN' satisfies Role)) {
      return NextResponse.redirect(new URL('/unauthorized', req.url));
    }

    if (path.startsWith('/doctor') && token?.role !== ('DOCTOR' satisfies Role)) {
      return NextResponse.redirect(new URL('/unauthorized', req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token }) => !!token,
    },
    pages: {
      signIn: '/auth/login',
    },
  }
);

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - / (home page - public)
     * - /auth (authentication pages)
     * - /api/auth (authentication endpoints)
     * - /api/cron (cron job endpoints - secured by CRON_SECRET)
     * - /ingest (PostHog reverse proxy rewrite target — must be public so
     *   posthog-js can fetch array.js and post events without auth redirects)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public assets
     */
    '/((?!^/$|auth|api/auth|api/cron|ingest|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
