"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import type { CustomerProfile } from "@/lib/customerAuth";
import CustomerShell, { CustomerLoading, Notice } from "@/app/customer/_components/CustomerShell";
import { fieldInput, fieldLabel, panel, panelTitle, primaryButton } from "@/app/components/booking/styles";

export default function CustomerProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [formData, setFormData] = useState({
    fullName: "",
    phone: "",
    studentId: "",
    university: "",
    faculty: "",
    programme: "",
    yearOfStudy: "",
    preferredRoute: "",
    preferredPickupPoint: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
  });

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const user = await getCurrentUser();
        if (!user) {
          router.push("/customer/login");
          return;
        }

        const res = await fetch("/api/customers/profile");
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.profile) {
            setProfile(data.profile);
            setFormData({
              fullName: data.profile.fullName || "",
              phone: data.profile.phone || "",
              studentId: data.profile.studentId || "",
              university: data.profile.university || "",
              faculty: data.profile.faculty || "",
              programme: data.profile.programme || "",
              yearOfStudy: data.profile.yearOfStudy?.toString() || "",
              preferredRoute: data.profile.preferredRoute || "",
              preferredPickupPoint: data.profile.preferredPickupPoint || "",
              emergencyContactName: data.profile.emergencyContactName || "",
              emergencyContactPhone: data.profile.emergencyContactPhone || "",
            });
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load profile");
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [router]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setAvatarError("");

    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(file.type)) {
      setAvatarError("Please upload a JPEG, PNG, or WEBP image");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setAvatarError("Image must be smaller than 5MB");
      return;
    }

    setAvatarUploading(true);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const res = await fetch("/api/customers/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profilePictureBase64: base64 }),
      });

      const result = await res.json();

      if (!result.success) {
        setAvatarError(result.error || "Failed to upload profile picture");
        return;
      }

      setProfile(result.profile);
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : "Failed to upload profile picture");
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const updateData: Record<string, unknown> = {
        fullName: formData.fullName,
        phone: formData.phone,
        studentId: formData.studentId || undefined,
        university: formData.university || undefined,
        faculty: formData.faculty || undefined,
        programme: formData.programme || undefined,
        yearOfStudy: formData.yearOfStudy ? parseInt(formData.yearOfStudy) : undefined,
        preferredRoute: formData.preferredRoute || undefined,
        preferredPickupPoint: formData.preferredPickupPoint || undefined,
        emergencyContactName: formData.emergencyContactName || undefined,
        emergencyContactPhone: formData.emergencyContactPhone || undefined,
      };

      const res = await fetch("/api/customers/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updateData),
      });

      const result = await res.json();

      if (!result.success) {
        setError(result.error || "Failed to save profile");
        return;
      }

      setProfile(result.profile);
      setSuccess("Your changes are saved.");
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <CustomerLoading active="profile" title="Profile" />;

  const field = (name: keyof typeof formData, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={name} className={fieldLabel}>{label}</label>
      <input id={name} name={name} type="text" value={formData[name]} onChange={handleChange} className={fieldInput} {...extra} />
    </div>
  );
  const fixed: [string, string | undefined][] = [
    ["Email", profile?.email],
    ["Customer number", profile?.customerNumber],
    ["Member since", profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : undefined],
  ];

  return (
    <CustomerShell active="profile" profile={profile} title="Profile" subtitle="Your details, ready for the next booking">
      {error && <Notice tone="bad">{error}</Notice>}
      {success && <Notice tone="good">{success}</Notice>}

      <form onSubmit={handleSubmit} className="grid gap-4 lg:grid-cols-[1fr_1.5fr] lg:gap-6">
        <section className={`${panel} h-fit`}>
          <div className="flex items-center gap-4">
            {profile?.profilePictureUrl ? (
              <Image src={profile.profilePictureUrl} width={80} height={80} className="h-20 w-20 flex-none rounded-full object-cover" alt="Your photo" />
            ) : (
              <span aria-hidden="true" className="grid h-20 w-20 flex-none place-items-center rounded-full bg-navy text-2xl font-extrabold text-white">
                {(profile?.fullName || "Me").split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("")}
              </span>
            )}
            <div className="min-w-0">
              <p className="break-words text-lg font-extrabold leading-tight text-navy">{profile?.fullName}</p>
              <label htmlFor="avatarUpload" className="mt-1 inline-flex min-h-11 cursor-pointer items-center text-[15px] font-bold text-navy underline decoration-orange decoration-2 underline-offset-4 focus-within:ring-4 focus-within:ring-orange/40">
                {avatarUploading ? "Uploading" : profile?.profilePictureUrl ? "Change photo" : "Add a photo"}
                <input id="avatarUpload" type="file" accept="image/jpeg,image/jpg,image/png,image/webp" onChange={handleAvatarChange} disabled={avatarUploading} className="sr-only" />
              </label>
            </div>
          </div>
          {avatarError && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{avatarError}</p>}
          <dl className="mt-4 divide-y divide-[#e6ebf3] border-t border-[#e6ebf3]">
            {fixed.filter(([, value]) => value).map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt className="flex-none text-[15px] text-slate-text">{label}</dt>
                <dd className="min-w-0 text-right text-[15px] font-bold [overflow-wrap:anywhere]">{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="grid min-w-0 gap-4 lg:gap-6">
          <section className={panel}>
            <h2 className={panelTitle}>Your details</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {field("fullName", "Full name", { autoComplete: "name" })}
              {field("phone", "Phone number", { type: "tel", autoComplete: "tel" })}
            </div>
          </section>

          {profile?.customerType === "student" && (
            <section className={panel}>
              <h2 className={panelTitle}>Your studies</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {field("studentId", "Student ID")}
                {field("university", "University")}
                {field("faculty", "Faculty")}
                {field("programme", "Programme")}
                <div>
                  <label htmlFor="yearOfStudy" className={fieldLabel}>Year of study</label>
                  <select id="yearOfStudy" name="yearOfStudy" value={formData.yearOfStudy} onChange={handleChange} className={fieldInput}>
                    <option value="">Choose a year</option>
                    {[1, 2, 3, 4, 5, 6].map((year) => <option key={year} value={year}>Year {year}</option>)}
                  </select>
                </div>
              </div>
            </section>
          )}

          <section className={panel}>
            <h2 className={panelTitle}>How you usually travel</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {field("preferredRoute", "Usual road", { placeholder: "Mzuzu to Lilongwe" })}
              {field("preferredPickupPoint", "Where you get on", { placeholder: "Mzuzu bus depot" })}
            </div>
          </section>

          <section className={panel}>
            <h2 className={panelTitle}>Someone we can call in an emergency</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {field("emergencyContactName", "Their name")}
              {field("emergencyContactPhone", "Their phone number", { type: "tel" })}
            </div>
          </section>

          <button type="submit" disabled={saving} className={`${primaryButton} w-full sm:w-fit`}>{saving ? "Saving" : "Save changes"}</button>
        </div>
      </form>
    </CustomerShell>
  );
}
