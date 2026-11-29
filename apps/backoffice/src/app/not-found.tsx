import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg space-y-3 px-4 py-16">
      <h1 className="text-xl font-bold">That page or record does not exist</h1>
      <p className="text-sm text-slate-600">The case or loan account may have a different reference.</p>
      <Link href="/queue" className="text-sm font-semibold text-blue-700 hover:underline">Go to your work queue</Link>
    </main>
  );
}
