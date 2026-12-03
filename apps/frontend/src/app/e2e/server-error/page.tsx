import { notFound } from "next/navigation";

// US-139.3: a Server Component that fails, to check what error.tsx shows in a
// production build and that the server log carries the digest.
export default async function ServerErrorTestPage() {
  if (process.env.ASTERISM_CONFIG_PROFILE !== "test") notFound();
  throw new Error(
    "E2E server error: private detail that must stay on the server",
  );
}
