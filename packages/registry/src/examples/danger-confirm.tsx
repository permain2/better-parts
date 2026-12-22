"use client";

import { DangerZone } from "@/components/danger-confirm";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function Example() {
  return (
    <DangerZone
      className="w-full max-w-2xl"
      actions={[
        {
          id: "transfer",
          title: "Transfer ownership",
          description: "Hand this workspace to another admin. You keep access as a member.",
          button: "Transfer workspace",
          onConfirm: () => wait(800),
        },
        {
          id: "delete",
          title: "Delete workspace",
          description: "Removes every sailing, booking and report.",
          button: "Delete workspace",
          phrase: "northern-routes",
          consequences: ["14 members lose access immediately", "1,208 future bookings are canceled and refunded", "Reports cannot be restored"],
          onConfirm: async () => {
            await wait(1100);
            throw new Error("3 payouts are still in transit. Try again after Friday.");
          },
        },
      ]}
    />
  );
}
