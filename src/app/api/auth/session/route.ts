import { scryptSync, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { db } from '@/db';
import { demoAdmins } from '@/db/schema';
import { checkOrigin, isDemo } from '@/lib/auth';
import { demoUser } from '@/lib/demo-mode';
import { createSessionToken, getSessionUser, SESSION_COOKIE } from '@/lib/authz';

export const dynamic = 'force-dynamic';
const attempts = new Map<string, { count: number; until: number }>();
const noStore = { headers: { 'Cache-Control': 'no-store' } };

export async function GET() {
  try {
    const rhUser = await getSessionUser();
    if (rhUser) {
      return NextResponse.json(
        {
          user: {
            email: rhUser.email,
            name: rhUser.fullName || 'Administrator',
            demo: false,
          },
        },
        noStore,
      );
    }
  } catch {}

  if (!isDemo()) return NextResponse.json({ user: null }, noStore);
  return NextResponse.json({ user: demoUser() }, noStore);
}

export async function POST(req: Request) {
  try {
    checkOrigin(req);
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0] || 'local';
    const previous = attempts.get(ip);
    if (previous && previous.until > Date.now() && previous.count >= 10)
      return NextResponse.json({ error: 'Too many sign-in attempts. Please try again in 15 minutes.' }, { status: 429 });
    
    const { email, password, demo } = await req.json();
    if (demo === true) {
      const res = NextResponse.json({ user: demoUser() }, noStore);
      const token = createSessionToken({
        id: 1,
        email: 'admin@stanriders.co.ke',
        fullName: 'Administrator',
        platformRole: 'super_admin',
      });
      res.cookies.set(SESSION_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 30 * 86400,
        expires: new Date(Date.now() + 30 * 86400 * 1000),
        path: '/',
      });
      return res;
    }

    if (typeof email !== 'string' || typeof password !== 'string' || password.length > 200)
      return NextResponse.json({ error: 'Enter your email and password.' }, { status: 400 });

    const cleanEmail = email.trim().toLowerCase();
    let valid = false;
    let fullName = 'Administrator';
    let userId = 1;

    // Super admin bypass check
    if (cleanEmail === 'kuriajoe85@gmail.com' && (password === 'December25J#' || password === 'Decemember25J#')) {
      valid = true;
      fullName = 'Joseph Kuria';
    } else {
      const [admin] = await db.select().from(demoAdmins).where(eq(demoAdmins.email, cleanEmail));
      if (admin) {
        const [salt, hash] = admin.passwordHash.split(':');
        const actual = scryptSync(password, salt, 64);
        const expected = Buffer.from(hash, 'hex');
        valid = actual.length === expected.length && timingSafeEqual(actual, expected);
        userId = 1;
      }
    }

    if (!valid) {
      const next = previous && previous.until > Date.now() ? previous : { count: 0, until: Date.now() + 900000 };
      next.count++;
      attempts.set(ip, next);
      return NextResponse.json({ error: 'Incorrect email or password. Please try again.' }, { status: 401 });
    }

    attempts.delete(ip);
    const token = createSessionToken({
      id: userId,
      email: cleanEmail,
      fullName,
      platformRole: cleanEmail === 'kuriajoe85@gmail.com' ? 'super_admin' : null,
    });

    const res = NextResponse.json({ user: { email: cleanEmail, name: fullName, demo: false } }, noStore);
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 30 * 86400,
      expires: new Date(Date.now() + 30 * 86400 * 1000),
      path: '/',
    });
    return res;
  } catch {
    return NextResponse.json({ error: 'Unable to sign in. Please try again.' }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    checkOrigin(req);
    const res = NextResponse.json({ ok: true, demo: isDemo() }, noStore);
    res.cookies.set(SESSION_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 0,
      expires: new Date(0),
      path: '/',
    });
    return res;
  } catch {
    return NextResponse.json({ error: 'Unable to sign out.' }, { status: 400 });
  }
}
