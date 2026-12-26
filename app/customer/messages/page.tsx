"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import type { CustomerProfile } from "@/lib/customerAuth";
import CustomerShell, { CustomerLoading } from "@/app/customer/_components/CustomerShell";
import MessagesPanel from "@/app/components/portal/MessagesPanel";

export default function CustomerMessagesPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const init = async () => {
      try {
        if (!(await getCurrentUser())) {
          router.push("/customer/login");
          return;
        }
        const profileRes = await fetch("/api/customers/profile");
        const profileData = profileRes.ok ? await profileRes.json() : null;
        if (profileData?.success && profileData.profile) setProfile(profileData.profile);
      } catch {
        // The messages still load without the profile's name and picture.
      }
      setLoading(false);
    };
    void init();
  }, [router]);

  if (loading) return <CustomerLoading active="messages" title="Messages" />;
  return (
    <CustomerShell active="messages" profile={profile} unreadCount={unread} title="Messages" subtitle="Write to our team, and read news about your trips">
      <MessagesPanel
        about="Ask us about a booking, a payment or a road."
        example={{ subject: "Change my travel date", message: "Include your booking number if you have one." }}
        news="Updates about your trips show here."
        onUnread={setUnread}
      />
    </CustomerShell>
  );
}
