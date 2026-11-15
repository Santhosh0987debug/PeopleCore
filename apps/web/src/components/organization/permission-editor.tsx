import type { PermissionKey } from '@peoplecore/shared';
import { Badge } from '../ui/badge';
import { permissionGroups } from '../../lib/permissions';

interface PermissionEditorProps {
  value: readonly PermissionKey[];
  onChange: (next: PermissionKey[]) => void;
  editable: boolean;
  grantedToActor: readonly PermissionKey[];
}

export function PermissionEditor({
  value,
  onChange,
  editable,
  grantedToActor,
}: PermissionEditorProps) {
  const selected = new Set(value);
  const actorSet = new Set(grantedToActor);
  const groups = permissionGroups();

  const toggle = (key: PermissionKey, checked: boolean) => {
    if (!editable || !actorSet.has(key)) {
      return;
    }

    const next = new Set(selected);
    if (checked) {
      next.add(key);
    } else {
      next.delete(key);
    }

    onChange(Array.from(next));
  };

  return (
    <div className="space-y-5">
      {groups.map((group) => {
        const selectable = group.permissions.filter((permission) => actorSet.has(permission.key));
        const allSelected =
          selectable.length > 0 && selectable.every((permission) => selected.has(permission.key));

        return (
          <fieldset key={group.module} className="border border-ink-900/15 bg-bone-50/60">
            <legend className="ml-3 px-1 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">
              {group.label}
            </legend>
            <div className="flex items-center justify-between gap-3 border-b border-ink-900/10 px-4 py-2.5">
              <p className="text-[10px] leading-5 text-ink-500">
                {selectable.length} of {group.permissions.length} available to your role
              </p>
              {editable && selectable.length > 0 ? (
                <label className="flex items-center gap-2 text-[9px] font-semibold text-ink-600">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(event) => {
                      const next = new Set(selected);
                      for (const permission of selectable) {
                        if (event.target.checked) {
                          next.add(permission.key);
                        } else {
                          next.delete(permission.key);
                        }
                      }
                      onChange(Array.from(next));
                    }}
                    className="h-3.5 w-3.5 accent-clay-600"
                  />
                  Select all
                </label>
              ) : null}
            </div>

            <ul className="divide-y divide-ink-900/[0.07]">
              {group.permissions.map((permission) => {
                const allowed = actorSet.has(permission.key);
                const disabled = !editable || !allowed;

                return (
                  <li key={permission.key}>
                    <label
                      className={`flex items-start gap-3 px-4 py-2.5 transition-colors ${
                        disabled
                          ? 'cursor-not-allowed opacity-70'
                          : 'cursor-pointer hover:bg-bone-100/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(permission.key)}
                        disabled={disabled}
                        onChange={(event) => toggle(permission.key, event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-clay-600"
                      />
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[9px] tracking-[0.03em] text-ink-800">
                            {permission.key}
                          </span>
                          {!allowed ? <Badge tone="outline">Not in your set</Badge> : null}
                        </span>
                        <span className="mt-0.5 block text-[9px] leading-4 text-ink-500">
                          {permission.description}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
    </div>
  );
}
