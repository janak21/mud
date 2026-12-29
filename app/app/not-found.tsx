import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[24rem] space-y-3 px-6 pt-[18vh]">
      <p className="num font-mono text-xs text-muted-foreground">404</p>
      <h1 className="text-xl font-bold tracking-[-0.02em]">This page does not exist</h1>
      <p className="text-muted-foreground">The link may be old, or the campaign was renamed.</p>
      <Button asChild variant="outline"><Link href="/">Go to your campaigns</Link></Button>
    </div>
  );
}
