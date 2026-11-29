"use client";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { MemoryCategory } from "@/lib/client";
import { cn } from "@/lib/utils";
import { CATEGORY_LABELS, MEMORY_MAX_CHARS } from "../lib";

/** What a memory form needs to know about its text before saving. */
export function memoryDraft(
  text: string,
  category: MemoryCategory | null,
  isUser: boolean,
) {
  const trimmed = text.trim();
  return {
    trimmed,
    tooLong: trimmed.length > MEMORY_MAX_CHARS,
    // Accessibility memories are always sensitive (ADR-0078).
    accessibility: isUser && category === "accessibility",
  };
}

/** The text, category (user memories) and sensitivity of a memory. */
export function MemoryFields({
  id,
  text,
  onTextChange,
  category,
  onCategoryChange,
  sensitive,
  onSensitiveChange,
  isUser,
  rows = 4,
  className,
}: {
  id: string;
  text: string;
  onTextChange: (text: string) => void;
  category: MemoryCategory;
  onCategoryChange: (category: MemoryCategory) => void;
  sensitive: boolean;
  onSensitiveChange: (sensitive: boolean) => void;
  isUser: boolean;
  rows?: number;
  className?: string;
}) {
  const { trimmed, tooLong, accessibility } = memoryDraft(
    text,
    category,
    isUser,
  );
  return (
    <FieldGroup className={cn(className)}>
      <Field>
        <FieldLabel htmlFor={`${id}-text`}>Memory</FieldLabel>
        <Textarea
          id={`${id}-text`}
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          aria-describedby={`${id}-count`}
          aria-invalid={tooLong}
          rows={rows}
          required
        />
        <FieldDescription id={`${id}-count`}>
          {trimmed.length} / {MEMORY_MAX_CHARS} characters
        </FieldDescription>
      </Field>
      {isUser && (
        <Field>
          <FieldLabel htmlFor={`${id}-category`}>Category</FieldLabel>
          <Select
            value={category}
            onValueChange={(value) => onCategoryChange(value as MemoryCategory)}
          >
            <SelectTrigger id={`${id}-category`} className="w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}
      <Field orientation="horizontal">
        <Checkbox
          id={`${id}-sensitive`}
          aria-describedby={`${id}-sensitive-description`}
          checked={accessibility || sensitive}
          disabled={accessibility}
          onCheckedChange={(checked) => onSensitiveChange(checked === true)}
        />
        <div className="flex flex-col gap-1">
          <FieldLabel htmlFor={`${id}-sensitive`}>Sensitive</FieldLabel>
          <FieldDescription id={`${id}-sensitive-description`}>
            {accessibility
              ? "Accessibility memories are always sensitive. Sensitive memories are labelled and never appear in logs."
              : "Labelled as sensitive, and never in logs."}
          </FieldDescription>
        </div>
      </Field>
    </FieldGroup>
  );
}
