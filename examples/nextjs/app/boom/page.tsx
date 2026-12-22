import { connection } from "next/server";

export default async function BoomPage() {
  // Without this the build would prerender the page, and throw there.
  await connection();
  throw new Error("boom");
}
