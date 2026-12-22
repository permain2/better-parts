"use client";

import { SignInCard } from "@/components/sign-in-card";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function Example() {
  return (
    <SignInCard
      title="Sign in to Harbourline"
      onEmail={async (email) => {
        await wait(800);
        if (email.endsWith("@example.com")) throw new Error("We cannot deliver to example.com. Use a real address.");
      }}
      onPasskey={async () => {
        await wait(1200);
        throw new Error("No passkey found on this device.");
      }}
    />
  );
}
