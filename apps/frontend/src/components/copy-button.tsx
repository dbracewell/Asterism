"use client";
import { Button, buttonVariants } from "@/components/ui/button";
import { Hint } from "@/components/ui/hint";
import { VariantProps } from "class-variance-authority";
import { CopyCheckIcon, CopyIcon } from "lucide-react";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";

export const CopyButton = ({
  text,
  className,
  variant = "ghost",
  size = "icon",
  disabled = false,
}: {
  text: string;
  disabled?: boolean;
  className?: string;
  variant?: VariantProps<typeof buttonVariants>["variant"];
  size?: VariantProps<typeof buttonVariants>["size"];
}) => {
  const { copy, copied, failed } = useCopyToClipboard(1000);
  const label = copied ? "Copied" : failed ? "Couldn't copy" : "Copy";
  return (
    <Hint asChild hint="Copy">
      <Button
        aria-label={label}
        variant={variant}
        size={size}
        disabled={!!copied || disabled}
        onClick={() => void copy(text)}
        className={className}
      >
        {copied ? <CopyCheckIcon /> : <CopyIcon />}
      </Button>
    </Hint>
  );
};
