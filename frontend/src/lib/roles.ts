import {
  Flame,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type RoleId = "citizen" | "rescue" | "admin";
export type AuthMode = "login" | "register";
export type HeadlineScale = "lead" | "display" | "support";

export type RoleDefinition = {
  id: RoleId;
  label: string;
  dashboardPath: string;
  icon: LucideIcon;
  canRegister: boolean;
  headline: Array<{ text: string; scale: HeadlineScale }>;
  description: string;
  meta: string;
  cardTitle: string;
  cardSubtitle: string;
};

export const ROLES: RoleDefinition[] = [
  {
    id: "citizen",
    label: "Citizen",
    dashboardPath: "/citizen",
    icon: UserRound,
    canRegister: true,
    headline: [
      { text: "See something.", scale: "lead" },
      { text: "Report it.", scale: "display" },
      { text: "Protect everyone.", scale: "support" },
    ],
    description:
      "Your eyes on the ground keep communities ahead of the fireline. Report thermal anomalies, share local context and follow verified updates.",
    meta: "Public access · Community reporting",
    cardTitle: "Welcome back",
    cardSubtitle:
      "Sign in to report what you see and follow verified alerts.",
  },
  {
    id: "rescue",
    label: "Rescue Team",
    dashboardPath: "/rescue",
    icon: Flame,
    canRegister: false,
    headline: [
      { text: "When the", scale: "lead" },
      { text: "heat rises,", scale: "display" },
      { text: "we move.", scale: "support" },
    ],
    description:
      "Coordinate field response with live thermal intelligence, verified incidents and a shared operational picture.",
    meta: "Field operations · Response coordination",
    cardTitle: "Rescue team sign in",
    cardSubtitle:
      "Access live incident intelligence and field coordination tools.",
  },
  {
    id: "admin",
    label: "Administrator",
    dashboardPath: "/admin",
    icon: ShieldCheck,
    canRegister: false,
    headline: [
      { text: "Guard the", scale: "lead" },
      { text: "system.", scale: "display" },
      { text: "Keep it safe.", scale: "support" },
    ],
    description:
      "Maintain secure access, data integrity and platform readiness across the Orbital Earth-Watch network.",
    meta: "Platform security · Access governance",
    cardTitle: "Administrator sign in",
    cardSubtitle:
      "Secure access for platform administration and governance.",
  },
];
