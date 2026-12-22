"use client";

import { CodeTabs, packageTabs } from "@/components/code-tabs";

export default function Example() {
  return (
    <div className="grid w-full max-w-lg gap-3">
      <CodeTabs syncKey="example" tabs={packageTabs({ install: "clsx tailwind-merge" })} />
      <CodeTabs syncKey="example" tabs={packageTabs({ run: "shadcn@latest init" })} />
    </div>
  );
}
