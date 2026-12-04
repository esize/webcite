"use client";

import type { ComponentProps } from "react";
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox";

export type Option = { value: string; label: string };

type InputProps = Pick<ComponentProps<typeof ComboboxInput>, "id" | "aria-label" | "className" | "placeholder" | "autoFocus" | "onKeyDown">;

/** Picks one value from a fixed list, with type-to-filter. */
export function OptionCombobox({
  options,
  value,
  onValueChange,
  disabled = false,
  ...inputProps
}: InputProps & {
  options: Option[];
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <Combobox
      items={options}
      value={options.find((option) => option.value === value) ?? null}
      onValueChange={(option) => {
        if (option) onValueChange(option.value);
      }}
      itemToStringLabel={(option) => option.label}
      isItemEqualToValue={(option, selected) => option.value === selected.value}
      disabled={disabled}
    >
      <ComboboxInput disabled={disabled} {...inputProps} />
      <ComboboxContent>
        <ComboboxEmpty>No matches.</ComboboxEmpty>
        <ComboboxList>
          {(option: Option) => (
            <ComboboxItem key={option.value} value={option}>
              {option.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
