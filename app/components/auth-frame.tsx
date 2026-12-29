import Image from "next/image";
import { Wordmark } from "@/components/app-sidebar";
import { AuthScene } from "@/components/auth-scene";

// Sign-in and first password share one frame: the form on the page, Mud's own table in its clay world beside it. A phone gets the form alone.
export function AuthFrame({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <main className="flex min-w-0 flex-col px-6 py-8">
        <div className="mx-auto flex w-full max-w-[22rem] items-center gap-2.5">
          <Image src="/mud-mark.png" alt="" width={56} height={56} priority className="size-9" />
          <Wordmark className="h-7" />
        </div>
        <div className="mx-auto my-auto w-full max-w-[22rem] py-10">
          <h1 className="text-[1.875rem] leading-tight font-bold tracking-[-0.03em]">{title}</h1>
          {note ? <p className="mt-1.5 text-muted-foreground">{note}</p> : null}
          <div className="mt-7">{children}</div>
        </div>
      </main>
      <AuthScene />
    </div>
  );
}
