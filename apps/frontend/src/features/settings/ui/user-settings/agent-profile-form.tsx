"use client";
import { EmptyState } from "@/components/empty-state";
import { ListSkeleton, LoadingState } from "@/components/loading-skeletons";
import { HelpIcon } from "@/components/help-icon";
import { HelpTopic } from "@/features/help/components/help-topic";
import { QueryError } from "@/components/query-error";
import { Required } from "@/components/required";
import { ModelSelector } from "@/components/settings/model-selector";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Field,
  FieldGroup,
  FieldLegend,
  FieldSet,
  FieldLabel as Label,
} from "@/components/ui/field";
import { Hint } from "@/components/ui/hint";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { client } from "@/lib/api";
import {
  MainAgentConfiguration,
  MainAgentUpdate,
  SubAgentDefinition,
} from "@/lib/client";
import {
  chatModelsListOptions,
  mainAgentUpdateMutation,
  subAgentCreateMutation,
  subAgentSkillsUpdateMutation,
  subAgentUpdateMutation,
  toolsGetActiveOptions,
} from "@/lib/client/@tanstack/react-query.gen";
import { useUser } from "@/features/auth/components/user-context";
import { SubAgentSkillsPicker } from "@/features/skills/components/sub-agent-skills-picker";
import { subAgentSkillsOptions } from "@/features/skills/queries";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { SubAgentToolWarning } from "./sub-agent-tool-warning";
import { InlineError } from "@/components/inline-error";
import { useForm, useWatch } from "react-hook-form";

export function MainAgentForm({
  configuration,
}: {
  configuration: MainAgentConfiguration;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Hint hint="Edit the main agent configuration" asChild>
        <DialogTrigger
          aria-label="Edit main configuration"
          className={buttonVariants({ variant: "ghost" })}
        >
          <PencilIcon />
        </DialogTrigger>
      </Hint>
      <DialogContent className="@container/agent sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>Main configuration</DialogTitle>
          <DialogDescription>
            Instructions and capabilities shared by your chats. Choose the model
            separately for each chat.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <ConfigurationForm
            configuration={configuration}
            complete={() => setOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function AgentProfileForm({
  profile,
  completeEditing,
}: {
  profile: SubAgentDefinition | null;
  completeEditing: () => void;
}) {
  const [creating, setCreating] = useState(false);
  const open = creating || profile !== null;
  const close = () => {
    setCreating(false);
    completeEditing();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) close();
        else setCreating(true);
      }}
    >
      <Hint hint="Create a new sub-agent" asChild>
        <DialogTrigger
          aria-label="Create sub-agent"
          className={buttonVariants({ variant: "ghost" })}
        >
          <PlusIcon />
        </DialogTrigger>
      </Hint>
      <DialogContent className="@container/agent sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            {profile ? "Edit sub-agent" : "Create sub-agent"}
          </DialogTitle>
          <DialogDescription>
            Each delegated worker uses its own fixed model.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <ConfigurationForm
            key={profile?.id ?? "new"}
            configuration={profile}
            subAgent
            complete={close}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** The form's text and number fields, as the inputs hold them. */
type ConfigurationValues = {
  name: string;
  description: string;
  prompt: string;
  maxSteps: number | string;
  temperature: string;
  max_tokens: string;
  top_p: string;
  presence_penalty: string;
  frequency_penalty: string;
  seed: string;
};

function ConfigurationForm({
  configuration,
  subAgent = false,
  complete,
}: {
  configuration: MainAgentConfiguration | SubAgentDefinition | null;
  subAgent?: boolean;
  complete: () => void;
}) {
  const router = useRouter();
  // Text and number fields; the browser checks required, min and max on submit.
  const { register, handleSubmit, control } = useForm<ConfigurationValues>({
    defaultValues: {
      name: configuration?.name ?? "",
      description: configuration?.description ?? "",
      prompt: configuration?.system_prompt ?? "",
      maxSteps: configuration?.max_steps ?? 5,
      temperature:
        configuration?.chat_parameters?.temperature?.toString() ?? "",
      max_tokens: configuration?.chat_parameters?.max_tokens?.toString() ?? "",
      top_p: configuration?.chat_parameters?.top_p?.toString() ?? "",
      presence_penalty:
        configuration?.chat_parameters?.presence_penalty?.toString() ?? "",
      frequency_penalty:
        configuration?.chat_parameters?.frequency_penalty?.toString() ?? "",
      seed: configuration?.chat_parameters?.seed?.toString() ?? "",
    },
  });
  const name = useWatch({ control, name: "name" });
  // The model a saved sub-agent is bound to; a new one has none yet (US-90.6).
  const savedModelId =
    configuration && "model_id" in configuration ? configuration.model_id : "";
  const [modelId, setModelId] = useState(savedModelId);
  const [tools, setTools] = useState(configuration?.tools ?? []);
  const toolQuery = useQuery({
    ...toolsGetActiveOptions({ client }),
    staleTime: 0,
  });
  const mainMutation = useMutation(mainAgentUpdateMutation({ client }));
  const createMutation = useMutation(subAgentCreateMutation({ client }));
  const updateMutation = useMutation(subAgentUpdateMutation({ client }));
  const skillsMutation = useMutation(subAgentSkillsUpdateMutation({ client }));
  const owner = useUser().id;
  // US-75.4: a sub-agent's own skills, saved after its definition.
  const editedId = subAgent && configuration ? configuration.id : null;
  const assignedSkills = useQuery(subAgentSkillsOptions(owner, editedId));
  const [skillDraft, setSkillDraft] = useState<string[] | null>(null);
  const skillIds = skillDraft ?? assignedSkills.data?.skill_ids ?? [];
  const pending =
    mainMutation.isPending ||
    createMutation.isPending ||
    updateMutation.isPending ||
    skillsMutation.isPending;
  const modelQuery = useQuery({
    ...chatModelsListOptions({ client }),
    enabled: subAgent,
    staleTime: 0,
  });
  const available = modelQuery.data ?? [];
  const [saveError, setSaveError] = useState(false);
  const selectableTools =
    toolQuery.data?.items.filter((tool) => tool.policy !== "context_managed") ??
    [];
  const internalTools =
    toolQuery.data?.items
      .filter((tool) => tool.policy === "context_managed")
      .map((tool) => tool.name) ?? [];
  const ordinaryTools = tools.filter((tool) => !internalTools.includes(tool));
  const missingTools = ordinaryTools.filter(
    (tool) => !selectableTools.some((item) => item.name === tool),
  );
  const invalidModel =
    subAgent &&
    (!available.some((model) => model.id === modelId && model.available) ||
      modelQuery.isPending ||
      modelQuery.isError);
  const submit = async (values: ConfigurationValues) => {
    if (
      pending ||
      invalidModel ||
      toolQuery.isPending ||
      toolQuery.isError ||
      missingTools.length ||
      (subAgent && !values.name.trim())
    )
      return;
    setSaveError(false);
    const optional = {
      top_p: values.top_p,
      presence_penalty: values.presence_penalty,
      frequency_penalty: values.frequency_penalty,
      seed: values.seed,
    };
    const body: MainAgentUpdate = {
      system_prompt: values.prompt,
      max_steps: Number(values.maxSteps),
      tools: ordinaryTools,
      chat_parameters: {
        ...configuration?.chat_parameters,
        // An empty optional setting is sent as null only if one was saved.
        ...Object.fromEntries(
          Object.entries(optional)
            .filter(
              ([key, value]) =>
                value !== "" ||
                configuration?.chat_parameters?.[
                  key as keyof typeof optional
                ] != null,
            )
            .map(([key, value]) => [key, value === "" ? null : Number(value)]),
        ),
        temperature:
          values.temperature === "" ? null : Number(values.temperature),
        max_tokens: values.max_tokens === "" ? null : Number(values.max_tokens),
      },
    };
    try {
      if (subAgent) {
        const subBody = {
          ...body,
          name: values.name.trim(),
          description: values.description,
          model_id: modelId,
        };
        const saved = configuration
          ? await updateMutation.mutateAsync({
              path: { agent_id: configuration.id },
              body: subBody,
            })
          : await createMutation.mutateAsync({ body: subBody });
        if (skillDraft !== null) {
          try {
            // Saving the definition moved its revision; the skills follow it.
            await skillsMutation.mutateAsync({
              path: { agent_id: saved.id },
              body: {
                skill_ids: skillDraft,
                expected_revision: saved.config_revision ?? 1,
              },
            });
          } catch {
            toast.error(
              "The sub-agent was saved, but its skills were not. Open it again to choose them.",
            );
            router.refresh();
            complete();
            return;
          }
        }
      } else await mainMutation.mutateAsync({ body });
      toast.success("Configuration saved");
      router.refresh();
      complete();
    } catch {
      setSaveError(true);
      toast.error("Could not save configuration");
    }
  };
  return (
    <form
      onSubmit={handleSubmit(submit)}
      className="flex min-h-0 flex-1 flex-col"
    >
      <FieldGroup className="flex min-w-0 flex-1 flex-col">
        <FieldSet disabled={pending} className="flex flex-1 flex-col gap-4">
          <FieldGroup>
            {subAgent && <SubAgentToolWarning />}
            {subAgent && (
              <>
                <Field>
                  <Required>
                    <Label htmlFor="agent-name">Name</Label>
                  </Required>
                  <Input
                    id="agent-name"
                    required
                    data-1p-ignore
                    maxLength={200}
                    {...register("name")}
                  />
                </Field>
                <Field>
                  <Label htmlFor="agent-description">Description</Label>
                  <Textarea
                    id="agent-description"
                    data-1p-ignore
                    {...register("description")}
                  />
                </Field>
                <Field>
                  <Required>
                    <Label htmlFor="agent-model">Model</Label>
                  </Required>
                  <ModelSelector
                    id="agent-model"
                    showCapabilities
                    onValueChange={setModelId}
                    value={modelId}
                    availableModels={available.filter((c) => c.available)}
                    disabled={modelQuery.isPending || modelQuery.isError}
                  />

                  {modelQuery.isPending && (
                    <LoadingState label="Loading models…">
                      <Skeleton className="h-3 w-1/3" />
                    </LoadingState>
                  )}
                  {modelQuery.isError && (
                    <EmptyState
                      role="alert"
                      className="flex-none p-3"
                      title="Models unavailable"
                      description={`The model list couldn't ${modelQuery.data ? "refresh" : "load"}; retry to choose a model.`}
                      action={
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void modelQuery.refetch()}
                        >
                          Retry models
                        </Button>
                      }
                    />
                  )}
                  {modelQuery.data &&
                    !available.some((model) => model.available) && (
                      <p>
                        No available models. Ask an administrator to enable one.
                      </p>
                    )}
                  {invalidModel &&
                    !modelQuery.isPending &&
                    !modelQuery.isError &&
                    (savedModelId && modelId === savedModelId ? (
                      <InlineError>
                        Choose an available model. The saved binding remains
                        until you save a replacement.
                      </InlineError>
                    ) : (
                      <p className="text-muted-foreground text-sm">
                        Choose the model this sub-agent always uses.
                      </p>
                    ))}
                </Field>
              </>
            )}
            <Field>
              <Label htmlFor="agent-prompt">Instructions</Label>
              <Textarea id="agent-prompt" {...register("prompt")} />
            </Field>
            <Field>
              <div className="flex items-center gap-1">
                <Label htmlFor="agent-steps">Maximum steps</Label>
                <HelpTopic id="settings.max-steps" />
              </div>
              <Input
                id="agent-steps"
                type="number"
                min={1}
                max={100}
                required
                {...register("maxSteps")}
              />
            </Field>
            <div className="flex flex-col gap-3">
              <h1 className="text-muted-foreground text-sm">
                Generation settings
              </h1>
              <FieldSet className="grid grid-cols-1 gap-2 @xl/agent:grid-cols-2 @4xl/agent:grid-cols-3">
                <Field>
                  <Label htmlFor="agent-temperature">Temperature</Label>
                  <Input
                    id="agent-temperature"
                    type="number"
                    min={0}
                    max={2}
                    step="any"
                    {...register("temperature")}
                  />
                </Field>
                <Field>
                  <Label htmlFor="agent-tokens">Maximum tokens</Label>
                  <Input
                    id="agent-tokens"
                    type="number"
                    min={1}
                    {...register("max_tokens")}
                  />
                </Field>
                {(
                  [
                    ["top_p", "Top P ", 0, 1, "any"],
                    ["presence_penalty", "Presence penalty ", -2, 2, "any"],
                    ["frequency_penalty", "Frequency penalty ", -2, 2, "any"],
                    ["seed", "Seed ", undefined, undefined, "1"],
                  ] as const
                ).map(([key, label, min, max, step]) => (
                  <Field key={key}>
                    <Label htmlFor={`agent-${key}`}>{label}</Label>
                    <Input
                      id={`agent-${key}`}
                      type="number"
                      min={min}
                      max={max}
                      step={step}
                      {...register(key)}
                    />
                  </Field>
                ))}
              </FieldSet>
            </div>
            <FieldSet className="grid grid-cols-1 gap-2 @xl/agent:grid-cols-2 @4xl/agent:grid-cols-3 @6xl/agent:grid-cols-4">
              <FieldLegend>Allowed tools</FieldLegend>
              {toolQuery.isPending && (
                <ListSkeleton
                  label="Loading tools…"
                  rows={3}
                  className="col-span-full"
                />
              )}
              {toolQuery.isError && (
                <div className="col-span-full">
                  <QueryError
                    query={toolQuery}

                    message="Could not load tools."
                  />
                </div>
              )}
              {!toolQuery.isPending &&
                !toolQuery.isError &&
                selectableTools.length === 0 && (
                  <p className="text-muted-foreground text-sm">
                    No active tools.
                  </p>
                )}
              {!toolQuery.isError &&
                selectableTools.map((tool) => (
                  <div key={tool.name} className="flex items-center gap-1">
                    <Label className="flex items-center gap-2">
                      <Checkbox
                        checked={tools.includes(tool.name)}
                        onCheckedChange={(checked) =>
                          setTools(
                            checked
                              ? [...tools, tool.name]
                              : tools.filter((value) => value !== tool.name),
                          )
                        }
                      />
                      {tool.name}
                    </Label>
                    <HelpIcon
                      label={`About ${tool.name}`}
                      text={tool.description}
                    />
                  </div>
                ))}
              {!toolQuery.isPending &&
                !toolQuery.isError &&
                missingTools.map((tool) => (
                  <Label key={tool} className="flex items-center gap-2">
                    <Checkbox
                      checked
                      onCheckedChange={() =>
                        setTools(tools.filter((value) => value !== tool))
                      }
                    />
                    {tool} (unavailable; remove to save)
                  </Label>
                ))}
            </FieldSet>
            {subAgent && (
              <SubAgentSkillsPicker
                owner={owner}
                selected={skillIds}
                onChange={setSkillDraft}
                loading={editedId !== null && assignedSkills.isPending}
                error={assignedSkills.error}
                retry={() => void assignedSkills.refetch()}
                retrying={assignedSkills.isFetching}
                modelSupportsTools={
                  available.find((model) => model.id === modelId)
                    ?.supports_tools ?? undefined
                }
              />
            )}
          </FieldGroup>
        </FieldSet>
        {saveError && (
          <EmptyState
            role="alert"
            className="flex-none p-3"
            title="Configuration not saved"
            description="Your edits are kept; check that the model and tools are available, then save again."
          />
        )}
        <Button
          type="submit"
          disabled={
            pending ||
            toolQuery.isPending ||
            toolQuery.isError ||
            invalidModel ||
            (subAgent && !name.trim()) ||
            missingTools.length > 0
          }
        >
          {pending ? "Saving…" : "Save configuration"}
        </Button>
      </FieldGroup>
    </form>
  );
}
