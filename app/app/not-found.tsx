import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[24rem] space-y-3 px-6 pt-[18vh]">
      <h1 className="text-xl font-bold tracking-[-0.02em]">This page does not exist</h1>
      <Button asChild variant="outline"><Link href="/">Go to Home</Link></Button>
    </div>
  );
}
