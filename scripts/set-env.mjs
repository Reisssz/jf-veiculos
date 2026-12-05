// Writes src/environments/environment.ts from SUPABASE_URL / SUPABASE_ANON_KEY (Vercel/Netlify builds).
// Leaves the file untouched when the variables are absent, so local development keeps working.
import { writeFileSync } from 'node:fs';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_ANON_KEY;

if (url && key) {
  const googleLogin = process.env.ENABLE_GOOGLE_LOGIN === 'true';
  writeFileSync(
    new URL('../src/environments/environment.ts', import.meta.url),
    `export const environment = {\n  supabaseUrl: ${JSON.stringify(url)},\n  supabaseAnonKey: ${JSON.stringify(key)},\n  enableGoogleLogin: ${googleLogin},\n};\n`,
  );
  console.log('environment.ts generated from environment variables');
} else {
  console.log('SUPABASE_URL/SUPABASE_ANON_KEY not set: keeping src/environments/environment.ts');
}
