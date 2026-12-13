/**
 * Who can do what inside a shared group. Pure, so the server actions and the
 * UI (which hides buttons) use the exact same rules.
 *
 * The group's creator is its admin. Every member can add expenses and payments,
 * edit or delete what they added, share the invite link and add people.
 */
export type GroupAction =
  | "add" // expenses and payments
  | "addPeople"
  | "editEntry"
  | "deleteEntry"
  | "invite"
  | "resetInvite"
  | "removeMember"
  | "toggleSimplify"
  | "deleteGroup"
  | "leave";

export type PermissionContext = {
  userId: string;
  /** The group's creator (admin). */
  createdBy: string;
  isGuest?: boolean;
  /** For editEntry / deleteEntry: who added the expense or payment. */
  entryCreatedBy?: string | null;
};

export function can(action: GroupAction, ctx: PermissionContext): boolean {
  const isAdmin = ctx.userId === ctx.createdBy;
  switch (action) {
    case "add":
    case "addPeople":
      return true;
    case "editEntry":
    case "deleteEntry":
      return isAdmin || (ctx.entryCreatedBy != null && ctx.entryCreatedBy === ctx.userId);
    case "invite":
      return !ctx.isGuest;
    case "resetInvite":
      return isAdmin && !ctx.isGuest;
    case "removeMember":
    case "toggleSimplify":
    case "deleteGroup":
      return isAdmin;
    case "leave":
      return !isAdmin;
  }
}
