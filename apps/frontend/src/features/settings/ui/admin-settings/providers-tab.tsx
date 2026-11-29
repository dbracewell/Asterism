"use client";

import { ListSkeleton } from "@/components/loading-skeletons";
import { QueryError } from "@/components/query-error";
import {
  CapabilityIcons,
  ProviderTypeLabel,
} from "@/components/settings/model-identity";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useReadWriteSearchParams } from "@/hooks/use-read-write-search-params";
import {
  apiKeyRequired,
  providerSchemaFor,
} from "@/features/settings/provider-schema";
import {
  SettingsPane,
  SettingsSaveBar,
} from "@/features/settings/ui/settings-section";
import { useSetupDraft } from "@/features/setup/setup-draft";
import { client } from "@/lib/api";
import {
  Llm,
  ProviderServiceInfo,
  ProviderSettings,
  ProviderSummary,
} from "@/lib/client";
import {
  appProviderModelsDiscoverAndSyncMutation,
  appProviderModelsListOptions,
  appProviderModelUpdateMutation,
  appProviderServicesListOptions,
  appProviderSettingsGetOptions,
  appProviderSettingsUpdateMutation,
} from "@/lib/client/@tanstack/react-query.gen";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  ComputerIcon,
  LoaderCircleIcon,
  PlusIcon,
  RefreshCwIcon,
  SaveIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type Control,
  type UseFormReturn,
  useFieldArray,
  useForm,
  useWatch,
} from "react-hook-form";
import {
  applyChoice,
  choiceOf,
  serviceEntry,
  type ServiceChoice,
} from "@/features/settings/provider-services";
import {
  LocalServerNote,
  ServiceSelect,
} from "@/features/settings/ui/provider-service-select";
import { toast } from "sonner";
import { z } from "zod";
import { formatNumber } from "@/lib/formatters";

const formSchemaFor = (catalog: readonly ProviderServiceInfo[] | undefined) =>
  z.object({
    llm_providers: z.array(providerSchemaFor(catalog)),
    draft_model_id: z.string().nullable().optional(),
  });

type Values = z.infer<ReturnType<typeof formSchemaFor>>;

type FormProvider = Values["llm_providers"][number];

const emptyProvider = (): FormProvider => ({
  id: self.crypto.randomUUID(),
  name: "",
  base_url: "",
  api_key: "",
  provider_type: "generic_openai",
  service: null,
});

type ModelDraft = {
  model: Llm;
  contextWindow: string;
  /** US dollars per million tokens; both empty means unpriced. */
  inputPrice: string;
  outputPrice: string;
};
type ModelDrafts = Record<string, ModelDraft>;
const modelDraft = (model: Llm): ModelDraft => ({
  model,
  contextWindow: model.context_window?.toString() ?? "",
  inputPrice: model.pricing?.input_per_million.toString() ?? "",
  outputPrice: model.pricing?.output_per_million.toString() ?? "",
});

/** Both prices, neither (null), or "invalid" for a half-filled or bad pair. */
function draftPricing(
  draft: Pick<ModelDraft, "inputPrice" | "outputPrice">,
): Llm["pricing"] | "invalid" {
  const input = draft.inputPrice.trim();
  const output = draft.outputPrice.trim();
  if (!input && !output) return null;
  const values = [Number(input), Number(output)];
  if (
    !input ||
    !output ||
    values.some((value) => !Number.isFinite(value) || value < 0)
  ) {
    return "invalid";
  }
  return { input_per_million: values[0], output_per_million: values[1] };
}

function ModelRow({
  draft,
  isDraft,
  onChange,
  onSetDraft,
}: {
  draft: ModelDraft;
  isDraft: boolean;
  onChange: (draft: ModelDraft) => void;
  onSetDraft: (id: string) => void;
}) {
  const { model, contextWindow, inputPrice, outputPrice } = draft;
  const isActive = model.is_active;
  const vision =
    model.supports_vision == null ? "unknown" : String(model.supports_vision);
  const toolSupport =
    model.supports_tools == null ? "unknown" : String(model.supports_tools);
  const changeModel = (changes: Partial<Llm>) =>
    onChange({ ...draft, model: { ...model, ...changes } });

  return (
    <FieldGroup className="rounded-surface grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-3 border p-3">
      <div className="flex min-w-0 items-center gap-2">
        <Checkbox
          id={`model-${model.id}-active`}
          checked={isActive}
          onCheckedChange={(value) =>
            changeModel({ is_active: value === true })
          }
        />
        <FieldLabel
          htmlFor={`model-${model.id}-active`}
          className="min-w-0 truncate"
          title={model.name}
        >
          {model.name}
        </FieldLabel>
        <CapabilityIcons model={model} />
      </div>
      <Field>
        <FieldLabel htmlFor={`model-${model.id}-context`}>
          Context window
        </FieldLabel>
        <Input
          id={`model-${model.id}-context`}
          type="number"
          min={1}
          value={contextWindow}
          onChange={(event) =>
            onChange({
              ...draft,
              contextWindow: event.target.value,
              model: {
                ...model,
                context_window_source: event.target.value.trim()
                  ? "manual"
                  : "unknown",
              },
            })
          }
          placeholder="Unknown"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`model-${model.id}-input-price`}>
          Input $ / 1M tokens
        </FieldLabel>
        <Input
          id={`model-${model.id}-input-price`}
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={inputPrice}
          onChange={(event) =>
            onChange({ ...draft, inputPrice: event.target.value })
          }
          placeholder="No price"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`model-${model.id}-output-price`}>
          Output $ / 1M tokens
        </FieldLabel>
        <Input
          id={`model-${model.id}-output-price`}
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          value={outputPrice}
          onChange={(event) =>
            onChange({ ...draft, outputPrice: event.target.value })
          }
          placeholder="No price"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`model-${model.id}-vision`}>
          Vision input
        </FieldLabel>
        <Select
          value={vision}
          onValueChange={(value) =>
            changeModel({
              supports_vision: value === "unknown" ? null : value === "true",
              vision_source: value === "unknown" ? "unknown" : "manual",
            })
          }
        >
          <SelectTrigger id={`model-${model.id}-vision`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="unknown">Unknown</SelectItem>
              <SelectItem value="true">Supported</SelectItem>
              <SelectItem value="false">Not supported</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor={`model-${model.id}-tools`}>Tool calls</FieldLabel>
        <Select
          value={toolSupport}
          onValueChange={(value) =>
            changeModel({
              supports_tools: value === "unknown" ? null : value === "true",
              tools_source: value === "unknown" ? "unknown" : "manual",
            })
          }
        >
          <SelectTrigger id={`model-${model.id}-tools`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="unknown">Unknown</SelectItem>
              <SelectItem value="true">Supported</SelectItem>
              <SelectItem value="false">Not supported</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <div className="flex flex-wrap items-end gap-2">
        <Button
          type="button"
          variant={isDraft ? "secondary" : "ghost"}
          onClick={() => {
            onChange(draft);
            onSetDraft(model.id);
          }}
          disabled={!isActive || isDraft}
        >
          {isDraft ? "Draft model" : "Set draft"}
        </Button>
      </div>
    </FieldGroup>
  );
}

/** Follows the unsaved provider-type choice so the header matches the form. */
function ProviderHeaderType({
  control,
  index,
  catalog,
}: {
  control: Control<Values>;
  index: number;
  catalog: readonly ProviderServiceInfo[] | undefined;
}) {
  const type = useWatch({
    control,
    name: `llm_providers.${index}.provider_type`,
  });
  const service = useWatch({ control, name: `llm_providers.${index}.service` });
  const entry = serviceEntry(
    choiceOf({ provider_type: type, service }),
    catalog,
  );
  return (
    <>
      <ProviderTypeLabel type={type} />
      {entry && (
        <span className="text-muted-foreground text-xs">{entry.label}</span>
      )}
    </>
  );
}

/** The service dropdown for one provider (ADR-0086); it sets the type, service, name and URL together. */
function ProviderServiceField({
  form,
  index,
  catalog,
}: {
  form: UseFormReturn<Values>;
  index: number;
  catalog: readonly ProviderServiceInfo[] | undefined;
}) {
  const path = `llm_providers.${index}` as const;
  const type = useWatch({
    control: form.control,
    name: `${path}.provider_type`,
  });
  const service = useWatch({ control: form.control, name: `${path}.service` });
  const current = choiceOf({ provider_type: type, service });
  const change = (next: ServiceChoice) => {
    const values = applyChoice(
      {
        name: form.getValues(`${path}.name`),
        base_url: form.getValues(`${path}.base_url`),
      },
      current,
      next,
      catalog,
    );
    const options = { shouldDirty: true, shouldValidate: true };
    form.setValue(`${path}.provider_type`, values.provider_type, options);
    form.setValue(`${path}.service`, values.service, options);
    form.setValue(`${path}.name`, values.name, options);
    form.setValue(`${path}.base_url`, values.base_url, options);
  };
  return (
    <Field>
      <FieldLabel htmlFor={`provider-service-${index}`}>Service</FieldLabel>
      <FieldContent>
        <ServiceSelect
          id={`provider-service-${index}`}
          value={current}
          onChange={change}
          catalog={catalog}
          ariaLabel={`Service for provider ${index + 1}`}
        />
      </FieldContent>
    </Field>
  );
}

/** Says when the API key may be left empty (US-125.3). */
function ProviderKeyHint({
  control,
  index,
  catalog,
}: {
  control: Control<Values>;
  index: number;
  catalog: readonly ProviderServiceInfo[] | undefined;
}) {
  const type = useWatch({
    control,
    name: `llm_providers.${index}.provider_type`,
  });
  const service = useWatch({ control, name: `llm_providers.${index}.service` });
  if (apiKeyRequired({ provider_type: type, service }, catalog)) return null;
  return (
    <FieldDescription>
      Optional: leave it empty for a server that doesn&apos;t check keys.
    </FieldDescription>
  );
}

function ProviderLocalNote({
  control,
  index,
  catalog,
}: {
  control: Control<Values>;
  index: number;
  catalog: readonly ProviderServiceInfo[] | undefined;
}) {
  const type = useWatch({
    control,
    name: `llm_providers.${index}.provider_type`,
  });
  const service = useWatch({ control, name: `llm_providers.${index}.service` });
  const baseUrl = useWatch({
    control,
    name: `llm_providers.${index}.base_url`,
  });
  const entry = serviceEntry(
    choiceOf({ provider_type: type, service }),
    catalog,
  );
  if (entry?.group !== "local") return null;
  return (
    <LocalServerNote id={`provider-local-note-${index}`} baseUrl={baseUrl} />
  );
}

function ModelCatalog({
  provider,
  draftModelId,
  onSetDraft,
  onRefresh,
  drafts,
  onChange,
}: {
  provider: ProviderSummary;
  draftModelId?: string | null;
  onSetDraft: (id: string) => void;
  onRefresh: (id: string) => void;
  drafts: ModelDrafts;
  onChange: (draft: ModelDraft) => void;
}) {
  const { getSearchParam, setSearchParams } = useReadWriteSearchParams();
  const searchProviderId = getSearchParam("provider");
  const [expanded, setExpanded] = useState(
    provider.id === searchProviderId ||
      getSearchParam("provider") === provider.id,
  );
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState<string | null>(getSearchParam("cursor"));
  const [previousCursors, setPreviousCursors] = useState<Array<string | null>>(
    [],
  );

  useEffect(() => {
    if (provider.id === searchProviderId) {
      setExpanded(true);
    }
    if (getSearchParam("provider") === provider.id) {
      setExpanded(true);
    }
  }, [provider.id, searchProviderId, getSearchParam]);

  const catalog = useQuery({
    ...appProviderModelsListOptions({
      client,
      path: { provider_id: provider.id },
      query: { query, cursor: cursor ?? undefined, limit: 50 },
    }),
    enabled: expanded,
  });

  const models = catalog.data?.models ?? [];

  const isFirstSearchRender = useRef(true);
  useEffect(() => {
    if (isFirstSearchRender.current) {
      // The mount-time run only resets state to its initial values, and firing
      // it late would wipe pagination the user already navigated to.
      isFirstSearchRender.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      setQuery(searchInput.trim());
      setCursor(null);
      setPreviousCursors([]);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const setAllModelsActive = (isActive: boolean) => {
    for (const model of models) {
      const draft = drafts[model.id] ?? modelDraft(model);
      onChange({ ...draft, model: { ...draft.model, is_active: isActive } });
    }
  };

  return (
    <div className="mt-4 border-t pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setExpanded(!expanded);
            if (!expanded) setSearchParams({ provider: provider.id });
          }}
        >
          {expanded
            ? `Hide models`
            : `Browse ${formatNumber(provider.model_count ?? 0)} models`}
          {expanded ? <ChevronUpIcon /> : <ChevronDownIcon />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => onRefresh(provider.id)}
        >
          <RefreshCwIcon />
          Refresh catalog
        </Button>
        <span className="text-muted-foreground text-sm">
          {formatNumber(provider.active_model_count ?? 0)} active
        </span>
      </div>
      <div className="text-muted-foreground mt-2 flex items-center gap-2 text-sm">
        <Button
          type="button"
          variant="ghost"
          onClick={() => void setAllModelsActive(true)}
          disabled={models.length === 0}
          title="Select all models displayed on this page"
        >
          Select All
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => void setAllModelsActive(false)}
          disabled={models.length === 0}
          title="Unselect all models displayed on this page"
        >
          Unselect All
        </Button>
      </div>
      {expanded && (
        <div className="mt-3 flex min-w-0 flex-col gap-3">
          <InputGroup>
            <InputGroupInput
              aria-label={`Search ${provider.name} models`}
              placeholder="Search models"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            {searchInput && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  aria-label={`Clear ${provider.name} model search`}
                  size="icon-xs"
                  onClick={() => setSearchInput("")}
                >
                  <XIcon />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
          {catalog.isLoading ? (
            <ListSkeleton label="Loading models…" rows={5} />
          ) : catalog.isError ? (
            <p role="alert">Models could not be loaded.</p>
          ) : (
            <>
              <p className="text-muted-foreground text-sm">
                {formatNumber(catalog.data?.total ?? 0)} matching models · 50
                per page
              </p>
              <div className="grid gap-2">
                {models.map((model) => (
                  <ModelRow
                    key={model.id}
                    draft={drafts[model.id] ?? modelDraft(model)}
                    onChange={onChange}
                    isDraft={draftModelId === model.id}
                    onSetDraft={onSetDraft}
                  />
                ))}
              </div>
              {models.length === 0 && (
                <p className="text-muted-foreground text-sm">
                  No matching models.
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={previousCursors.length === 0}
                  onClick={() => {
                    const previous = previousCursors.at(-1) ?? null;
                    setPreviousCursors((items) => items.slice(0, -1));
                    setCursor(previous);
                  }}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!catalog.data?.next_cursor}
                  onClick={() => {
                    setPreviousCursors((items) => [...items, cursor]);
                    setCursor(catalog.data?.next_cursor ?? null);
                  }}
                >
                  Next
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ProvidersForm({ appSettings }: { appSettings: ProviderSettings }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<ModelDrafts>({});
  const [isSaving, setIsSaving] = useState(false);
  const services = useQuery(appProviderServicesListOptions({ client }));
  const schema = useMemo(() => formSchemaFor(services.data), [services.data]);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      llm_providers: appSettings.llm_providers ?? [],
      draft_model_id: appSettings.draft_model_id ?? null,
    },
    mode: "onBlur",
  });
  const {
    control,
    formState,
    getValues,
    handleSubmit,
    register,
    reset,
    setValue,
    trigger,
  } = form;

  const { fields, append, remove } = useFieldArray({
    control,
    name: "llm_providers",
    keyName: "fieldKey",
  });

  const saveProviders = useMutation({
    ...appProviderSettingsUpdateMutation({ client }),
  });

  const refreshCatalog = useMutation({
    ...appProviderModelsDiscoverAndSyncMutation({ client }),
    onSuccess: () => {
      router.refresh();
      toast.success("Model catalog refreshed.");
    },
    onError: () =>
      toast.error(
        "Model discovery failed. Check the provider connection and try again.",
      ),
  });

  const updateModel = useMutation(appProviderModelUpdateMutation({ client }));
  const draftModelId = useWatch({ control, name: "draft_model_id" });
  const hasChanges =
    Object.keys(formState.dirtyFields).length > 0 ||
    Object.keys(drafts).length > 0;

  useEffect(() => {
    reset(
      {
        llm_providers: appSettings.llm_providers ?? [],
        draft_model_id: appSettings.draft_model_id ?? null,
      },
      { keepDirtyValues: true },
    );
  }, [appSettings, reset]);

  const save = async (values: Values, message?: string) => {
    const pending = Object.values(drafts).filter(({ model }) =>
      values.llm_providers.some(
        (provider) => provider.id === model.provider_id,
      ),
    );
    const updates = pending.map((draft) => ({
      model: draft.model,
      context: draft.contextWindow.trim() ? Number(draft.contextWindow) : null,
      pricing: draftPricing(draft),
    }));
    if (
      updates.some(
        ({ context }) =>
          context != null && (!Number.isSafeInteger(context) || context < 1),
      )
    ) {
      toast.error("Context window must be a positive whole number.");
      throw new Error("Invalid context window");
    }
    if (updates.some(({ pricing }) => pricing === "invalid")) {
      toast.error(
        "Enter both prices as non-negative numbers, or leave both empty.",
      );
      throw new Error("Invalid pricing");
    }
    setIsSaving(true);
    try {
      // Save models first so a newly enabled model can be selected as the draft.
      for (const { model, context, pricing } of updates) {
        await updateModel.mutateAsync({
          path: { provider_id: model.provider_id, model_id: model.id },
          body: {
            is_active: model.is_active,
            context_window: context,
            supports_vision: model.supports_vision,
            supports_tools: model.supports_tools,
            tools_source: model.tools_source,
            context_window_source: model.context_window_source,
            vision_source: model.vision_source,
            pricing: pricing === "invalid" ? null : pricing,
          },
        });
      }
      await saveProviders.mutateAsync({ body: values });
      setDrafts({});
      reset(values);
      router.refresh();
      if (message) toast.success(message);
    } catch {
      toast.error(
        "Could not save all settings. Your edits are kept; retry Save.",
      );
      throw new Error("Provider settings save failed");
    } finally {
      setIsSaving(false);
    }
  };

  const refresh = async (providerId: string) => {
    if (!(await trigger())) return;
    try {
      await save(getValues());
      await refreshCatalog.mutateAsync({ path: { provider_id: providerId } });
    } catch {
      /* mutations report errors */
    }
  };

  useSetupDraft({
    dirty: hasChanges,
    save: async () => {
      // The form shows what is wrong; the walkthrough keeps the step open.
      if (!(await trigger())) throw new Error("Provider settings are invalid");
      await save(getValues(), "Settings saved.");
    },
  });

  const changeDraft = (draft: ModelDraft) => {
    setDrafts((current) => ({ ...current, [draft.model.id]: draft }));
    if (
      !draft.model.is_active &&
      draft.model.id === getValues("draft_model_id")
    ) {
      setValue("draft_model_id", null, { shouldDirty: true });
    }
  };

  const setDraft = (modelId: string) => {
    setValue("draft_model_id", modelId, { shouldDirty: true });
  };

  const deleteProvider = (index: number) => {
    const providerId = getValues(`llm_providers.${index}.id`);
    if (
      appSettings.draft_model?.provider_id === providerId ||
      Object.values(drafts).some(
        ({ model }) =>
          model.provider_id === providerId &&
          model.id === getValues("draft_model_id"),
      )
    ) {
      setValue("draft_model_id", null, { shouldDirty: true });
    }
    remove(index);
  };

  return (
    <form
      className="flex min-w-0 flex-1 flex-col"
      onSubmit={handleSubmit((values) => {
        void save(values, "Settings saved.").catch(() => undefined);
      })}
    >
      <fieldset disabled={isSaving} className="contents">
        <SettingsPane
          title="Providers"
          description={
            appSettings.draft_model
              ? `OpenAI API compatible providers and their models. Draft model: ${appSettings.draft_model.provider_name} — ${appSettings.draft_model.name}.`
              : "OpenAI API compatible providers and their models. Choose an active model below to use as the draft model."
          }
          actions={
            <Button
              type="button"
              variant="outline"
              onClick={() => append(emptyProvider())}
            >
              <PlusIcon /> Add provider
            </Button>
          }
        >
          <div className="flex min-w-0 flex-col gap-3">
            {fields.length === 0 ? (
              <div className="text-muted-foreground bg-card rounded-surface flex flex-col items-center justify-center gap-3 border border-dashed p-8 text-sm">
                <ComputerIcon className="text-muted-foreground/50 size-10" />
                <h4 className="max-w-sm text-center text-xl">
                  No providers configured yet. Add one to get started.
                </h4>
                <Button type="button" onClick={() => append(emptyProvider())}>
                  <PlusIcon /> Add Provider
                </Button>
              </div>
            ) : null}
            {fields.map((field, index) => {
              const errors = formState.errors.llm_providers?.[index];
              const provider = appSettings.llm_providers?.find(
                (item) => item.id === field.id,
              ) ?? { ...field, model_count: 0, active_model_count: 0 };
              return (
                <FieldSet
                  key={field.fieldKey}
                  className="bg-background/30 rounded-surface min-w-0 border p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <FieldTitle className="text-base! font-medium!">
                        {field.name.trim() || `Provider ${index + 1}`}
                      </FieldTitle>
                      <ProviderHeaderType
                        control={control}
                        index={index}
                        catalog={services.data}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => deleteProvider(index)}
                      aria-label={`Delete provider ${index + 1}`}
                    >
                      <Trash2Icon />
                    </Button>
                  </div>
                  <FieldGroup>
                    <Input
                      type="hidden"
                      {...register(`llm_providers.${index}.id`)}
                    />
                    <ProviderServiceField
                      form={form}
                      index={index}
                      catalog={services.data}
                    />
                    <Field>
                      <FieldLabel htmlFor={`provider-name-${index}`}>
                        Provider Name
                      </FieldLabel>
                      <FieldContent>
                        <Input
                          data-1p-ignore
                          id={`provider-name-${index}`}
                          {...register(`llm_providers.${index}.name`)}
                        />
                        <FieldError errors={[errors?.name]} />
                      </FieldContent>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`provider-base-url-${index}`}>
                        Base URL
                      </FieldLabel>
                      <FieldContent>
                        <Input
                          data-1p-ignore
                          id={`provider-base-url-${index}`}
                          placeholder="https://api.example.com/v1"
                          {...register(`llm_providers.${index}.base_url`)}
                        />
                        <FieldError errors={[errors?.base_url]} />
                        <ProviderLocalNote
                          control={control}
                          index={index}
                          catalog={services.data}
                        />
                      </FieldContent>
                    </Field>
                    <Field>
                      <FieldLabel htmlFor={`provider-api-key-${index}`}>
                        API Key
                      </FieldLabel>
                      <FieldContent>
                        <Input
                          data-1p-ignore
                          id={`provider-api-key-${index}`}
                          type="password"
                          {...register(`llm_providers.${index}.api_key`)}
                        />
                        <ProviderKeyHint
                          control={control}
                          index={index}
                          catalog={services.data}
                        />
                        <FieldError errors={[errors?.api_key]} />
                      </FieldContent>
                    </Field>
                  </FieldGroup>
                  <ModelCatalog
                    provider={provider}
                    draftModelId={draftModelId}
                    onSetDraft={setDraft}
                    onRefresh={refresh}
                    drafts={drafts}
                    onChange={changeDraft}
                  />
                </FieldSet>
              );
            })}
          </div>
          <SettingsSaveBar
            dirty={hasChanges}
            status="Provider and model edits apply when you click Save."
          >
            <Button type="submit" disabled={isSaving}>
              {isSaving ? (
                <LoaderCircleIcon className="animate-spin" />
              ) : (
                <SaveIcon />
              )}
              Save
            </Button>
          </SettingsSaveBar>
        </SettingsPane>
      </fieldset>
    </form>
  );
}

export function ProvidersTab({
  appSettings,
}: {
  appSettings?: ProviderSettings;
}) {
  const providerSettings = useQuery({
    ...appProviderSettingsGetOptions({ client }),
    enabled: appSettings === undefined,
  });

  const settings = appSettings ?? providerSettings.data;

  if (appSettings === undefined && providerSettings.isLoading) {
    return <ListSkeleton label="Loading provider settings…" detail />;
  }

  if (providerSettings.isError || settings == null) {
    return (
      <QueryError
        error={providerSettings.error}
        message="Provider settings could not be loaded."
        retry={() => providerSettings.refetch()}
        isRetrying={providerSettings.isRefetching}
      />
    );
  }

  return <ProvidersForm appSettings={settings} />;
}
