"use client";

import { CopyPlus, Link2 } from "lucide-react";
import { useState } from "react";
import { setRoles } from "@/admin/actions";
import { linkName } from "@/admin/people-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldError } from "@/components/ui/field";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import type { CaseType } from "@/content/cases";
import type { PersonOption } from "@/content/people";
import { type PersonKind, type Role, roleLabel, rolesFor, roleSide, sideNames } from "@/content/roles";
import { PersonPicker } from "./person-picker";
import { SaveButton } from "./save-button";
import { useAdminAction } from "./use-action";

export type Holder = { personId: number; displayName: string; kind: PersonKind };
export type RoleRow = { person: Holder | null; name: string; role: Role | "" };
type Row = RoleRow & { key: number };

function RoleSelect({ row, caseType, onChange }: { row: Row; caseType: CaseType; onChange: (role: Role | "") => void }) {
  const allowed = rolesFor(row.person?.kind ?? "individual");
  const sides = sideNames(caseType);
  const groups = [
    ["Court", allowed.filter((role) => roleSide(role) === "court")],
    [`${sides.plaintiff}'s side`, allowed.filter((role) => roleSide(role) === "plaintiff")],
    [`${sides.defendant}'s side`, allowed.filter((role) => roleSide(role) === "defendant")],
    ["Others", allowed.filter((role) => roleSide(role) === "other")],
  ] as const;
  return (
    <NativeSelect
      aria-label={`Role for ${row.name}`}
      size="sm"
      className="w-44"
      value={row.role}
      onChange={(event) => onChange(event.target.value as Role | "")}
    >
      <NativeSelectOption value="">No role</NativeSelectOption>
      {groups.map(([label, roles]) => (
        <NativeSelectOptGroup key={label} label={label}>
          {roles.map((role) => (
            <NativeSelectOption key={role} value={role}>
              {roleLabel(role, caseType)}
            </NativeSelectOption>
          ))}
        </NativeSelectOptGroup>
      ))}
    </NativeSelect>
  );
}

/**
 * Gives Roles to the people in a Case, Judicial Officers included. Names not
 * linked to a Person can be saved as they are, or linked here.
 */
export function RolesEditor({
  threadId,
  caseType,
  roles,
  posters,
  isCorrected,
}: {
  threadId: number;
  caseType: CaseType;
  roles: RoleRow[];
  /** People who posted in the Case but hold no Role, offered with no role. */
  posters: Holder[];
  isCorrected: boolean;
}) {
  const { run, isPending, error } = useAdminAction();
  const [rows, setRows] = useState<Row[]>(() =>
    [...roles, ...posters.map((person) => ({ person, name: person.displayName, role: "" as const }))].map((row, key) => ({ ...row, key })),
  );
  const [nextKey, setNextKey] = useState(rows.length);
  const [linking, setLinking] = useState<Row | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  const update = (key: number, change: Partial<RoleRow>) => setRows(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const append = (row: RoleRow, after?: number) => {
    const added = { ...row, key: nextKey };
    setNextKey(nextKey + 1);
    const index = after === undefined ? rows.length : rows.findIndex((item) => item.key === after) + 1;
    setRows([...rows.slice(0, index), added, ...rows.slice(index)]);
  };

  const choose = async (option: PersonOption) => {
    const person = { personId: option.personId, displayName: option.displayName, kind: option.kind };
    if (!linking) return append({ person, name: person.displayName, role: "" });
    setLinkError(null);
    const result = await linkName(person.personId, linking.name).catch(() => ({ error: "That name couldn't be linked." }));
    if ("error" in result) return setLinkError(result.error);
    setRows(rows.map((row) => (row.person === null && row.name === linking.name ? { ...row, person, name: person.displayName } : row)));
    setLinking(null);
  };

  return (
    <div className="flex flex-col gap-3">
      <FieldDescription className="text-xs">
        Give each person their Role in this Case. Someone with no role is left out.
      </FieldDescription>
      <ul className="flex flex-col gap-1.5">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-1.5">
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="truncate">{row.name}</span>
              {!row.person && <Badge variant="outline">Not linked</Badge>}
            </span>
            {!row.person && (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={`Link ${row.name} to a Person`}
                onClick={() => setLinking(linking?.key === row.key ? null : row)}
              >
                <Link2 />
              </Button>
            )}
            <Button size="icon-xs" variant="ghost" aria-label={`Give ${row.name} another Role`} onClick={() => append({ ...row, role: "" }, row.key)}>
              <CopyPlus />
            </Button>
            <RoleSelect row={row} caseType={caseType} onChange={(role) => update(row.key, { role })} />
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1.5">
        <p className="text-xs text-muted-foreground">
          {linking ? (
            <>
              Link &ldquo;{linking.name}&rdquo; to a Person. The name becomes one of their Aliases.{" "}
              <button type="button" className="underline underline-offset-4" onClick={() => setLinking(null)}>
                Cancel
              </button>
            </>
          ) : (
            "Add someone else"
          )}
        </p>
        <PersonPicker
          key={linking?.key ?? "add"}
          label={linking ? `Link ${linking.name}` : "Add a person"}
          initialQuery={linking?.name}
          onChoose={choose}
        />
        {linkError && <FieldError>{linkError}</FieldError>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <SaveButton
          isPending={isPending}
          onClick={() =>
            run(() =>
              setRoles(
                threadId,
                rows.flatMap(({ person, name, role }) => {
                  if (!role) return [];
                  return [person ? { personId: person.personId, role } : { name, role }];
                }),
              ),
            )
          }
        >
          Save people
        </SaveButton>
        {isCorrected && (
          <Button size="sm" variant="ghost" disabled={isPending} onClick={() => run(() => setRoles(threadId, null))}>
            Use detected
          </Button>
        )}
      </div>
      {error && <FieldError>{error}</FieldError>}
    </div>
  );
}
