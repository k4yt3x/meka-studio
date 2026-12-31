import type { Schema } from '../api/client';
import type { ProviderOrder } from '../connections/storage';

/**
 * Meka's backends, each with the model `meka profile add` suggests on it in Meka 0.98.0, and with
 * `token` where its issuer mints a long-lived token to sign in with in place of the browser, which
 * names what prints one: Meka 0.100.0, crates/meka-base/src/config.rs::Backend::takes_token.
 */
export const BACKENDS = [
  {
    id: 'anthropic-messages',
    label: 'Anthropic Messages API',
    subscription: false,
    model: 'claude-opus-5-6',
  },
  {
    id: 'claude-subscription',
    label: 'Claude subscription',
    subscription: true,
    token: 'claude setup-token',
    model: 'claude-opus-5-6',
  },
  {
    id: 'openai-responses',
    label: 'OpenAI Responses API',
    subscription: false,
    model: 'gpt-6.3-astra',
  },
  {
    id: 'openai-chat-completions',
    label: 'OpenAI Chat Completions API',
    subscription: false,
    model: 'gpt-6.3-astra',
  },
  {
    id: 'chatgpt-subscription',
    label: 'ChatGPT subscription',
    subscription: true,
    model: 'gpt-6.3-astra',
  },
  {
    id: 'gemini-interactions',
    label: 'Gemini Interactions API',
    subscription: false,
    model: 'gemini-4-neon',
  },
  {
    id: 'google-ai-subscription',
    label: 'Google AI subscription',
    subscription: true,
    model: 'gemini-4-neon-high',
  },
] as const;

export function backendLabel(backend: string | null | undefined) {
  return BACKENDS.find((entry) => entry.id === backend)?.label ?? backend ?? 'Unknown backend';
}
/** A model to name as an example on `backend`, or on the first one where it is not known. */
export function exampleModel(backend: string | null | undefined) {
  return (BACKENDS.find((entry) => entry.id === backend) ?? BACKENDS[0]).model;
}
/** A subscription signs in through the browser; every other backend takes an API key. */
export function isSubscription(backend: string | null | undefined) {
  return BACKENDS.some((entry) => entry.id === backend && entry.subscription);
}
/**
 * What prints the long-lived token an account on `backend` also signs in with; none where the
 * backend takes no such token.
 */
export function tokenSource(backend: string | null | undefined) {
  const entry = BACKENDS.find((entry) => entry.id === backend);
  return entry && 'token' in entry ? entry.token : undefined;
}

// Meka 0.98.0: crates/meka-base/src/config.rs::Backend::reads_account_key, reads_profile_key and
// loads_deferred_tools_natively. Meka refuses a key the backend never reads, and `native` where it
// has no way of its own to load a tool, so the forms offer only these.
export function readsAccountKey(backend: string, key: string) {
  if (key === 'client_id' || key === 'oauth_token_url') return isSubscription(backend);
  if (key === 'interleaved_thinking') return backend === 'anthropic-messages';
  if (key === 'prompt_cache_key') return backend === 'openai-responses';
  if (key === 'stream_usage') return backend === 'openai-chat-completions';
  if (key === 'max_tool_name_bytes') return !isSubscription(backend);
  return true;
}
export function readsProfileKey(backend: string | null | undefined, key: string) {
  if (key === 'thinking_display') return backend === 'claude-subscription';
  if (key === 'thinking' || key === 'thinking_budget')
    return backend === 'anthropic-messages' || backend === 'claude-subscription';
  if (key === 'cache_control') return backend === 'anthropic-messages';
  if (key === 'encrypted_reasoning') return backend === 'openai-responses';
  if (key === 'reasoning_summary')
    return backend === 'openai-responses' || backend === 'gemini-interactions';
  if (key === 'cyber_access_program') return backend === 'chatgpt-subscription';
  // A Google AI subscription's model id carries its effort, as `gemini-4-neon-high` does.
  if (key === 'effort') return backend !== 'google-ai-subscription';
  // The subscriptions send their official client's request, which takes no fields of the user's.
  if (key === 'parameters') return !isSubscription(backend);
  return true;
}

/** The ways a profile on `backend` can carry the tools the agent has not loaded. */
export function deferredToolsValues(backend: string | null | undefined) {
  return backend === 'openai-chat-completions' || backend === 'google-ai-subscription'
    ? ['append', 'indirect']
    : ['native', 'append', 'indirect'];
}

/** What is wrong with request parameters typed as `text`, if anything: they are a JSON object. */
export function parametersProblem(text: string): string | undefined {
  if (!text.trim()) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return undefined;
  } catch {
    // Said below.
  }
  return 'Write a JSON object, such as {"temperature": 0.6}.';
}

/** A profile as its form holds it: every setting as entered, blank for one left to its default. */
export interface ProfileDraft {
  name: string;
  account: string;
  model: string;
  fallbacks: string[];
  makeDefault: boolean;
  context_window: string;
  max_output_tokens: string;
  max_request_bytes: string;
  effort: string;
  vision: string;
  deferred_tools: string;
  thinking: string;
  thinking_budget: string;
  cache_control: string;
  thinking_display: string;
  encrypted_reasoning: string;
  reasoning_summary: string;
  cyber_access_program: string;
  /** The fields sent with every request as written, as the JSON object typed. */
  parameters: string;
}
const counts = [
  'context_window',
  'max_output_tokens',
  'max_request_bytes',
  'thinking_budget',
] as const;
const words = [
  'effort',
  'deferred_tools',
  'thinking',
  'thinking_display',
  'cyber_access_program',
] as const;
const switches = ['vision', 'cache_control', 'encrypted_reasoning', 'reasoning_summary'] as const;
type Settings = Pick<
  Schema['PatchProfileRequest'],
  (typeof counts)[number] | (typeof words)[number] | (typeof switches)[number] | 'parameters'
>;

export function profileDraft(profile?: Schema['ProfileDetailView']): ProfileDraft {
  const text = (value: string | number | boolean | null | undefined) =>
    value === null || value === undefined ? '' : String(value);
  return {
    name: profile?.name ?? '',
    account: profile?.account ?? '',
    model: profile?.model ?? '',
    fallbacks: profile?.fallbacks ?? [],
    makeDefault: profile?.default ?? false,
    context_window: text(profile?.context_window),
    max_output_tokens: text(profile?.max_output_tokens),
    max_request_bytes: text(profile?.max_request_bytes),
    effort: text(profile?.effort),
    vision: text(profile?.vision),
    deferred_tools: text(profile?.deferred_tools),
    thinking: text(profile?.thinking),
    thinking_budget: text(profile?.thinking_budget),
    cache_control: text(profile?.cache_control),
    thinking_display: text(profile?.thinking_display),
    encrypted_reasoning: text(profile?.encrypted_reasoning),
    reasoning_summary: text(profile?.reasoning_summary),
    cyber_access_program: text(profile?.cyber_access_program),
    parameters: profile?.parameters ? JSON.stringify(profile.parameters, null, 2) : '',
  };
}

/** The settings a draft states for `backend`, typed; one it leaves blank, or the backend never
 * reads or does not take as it stands, is absent. */
function settings(draft: ProfileDraft, backend: string | null | undefined): Settings {
  const stated: Settings = {};
  for (const key of counts)
    if (draft[key].trim() && readsProfileKey(backend, key)) stated[key] = Number(draft[key]);
  for (const key of words)
    if (draft[key].trim() && readsProfileKey(backend, key)) stated[key] = draft[key].trim();
  // One picked for another account's backend, which the form shows as Default on this one.
  if (stated.deferred_tools && !deferredToolsValues(backend).includes(stated.deferred_tools))
    delete stated.deferred_tools;
  for (const key of switches)
    if (draft[key] && readsProfileKey(backend, key)) stated[key] = draft[key] === 'true';
  if (draft.parameters.trim() && readsProfileKey(backend, 'parameters')) {
    const problem = parametersProblem(draft.parameters);
    if (problem) throw new Error(`Request parameters: ${problem}`);
    stated.parameters = JSON.parse(draft.parameters) as Record<string, unknown>;
  }
  return stated;
}

export function createProfileBody(
  draft: ProfileDraft,
  backend: string | null | undefined,
): Schema['CreateProfileRequest'] {
  return {
    name: draft.name.trim(),
    account: draft.account,
    model: draft.model.trim(),
    ...(draft.fallbacks.length ? { fallbacks: draft.fallbacks } : {}),
    ...settings(draft, backend),
    ...(draft.makeDefault ? { default: true } : {}),
  };
}

/** What an edit changed: a new value for each setting that moved, `null` for one cleared. The
 * name is not in it, since Meka takes a rename on its own. */
export function patchProfileBody(
  initial: ProfileDraft,
  draft: ProfileDraft,
  backend: string | null | undefined,
): Schema['PatchProfileRequest'] {
  const before = settings(initial, backend);
  const after = settings(draft, backend);
  const patch: Record<string, unknown> = {};
  for (const key of [...counts, ...words, ...switches])
    if (before[key] !== after[key]) patch[key] = after[key] ?? null;
  // Sent whole, as Meka replaces them whole: only when what they say changed, not their spacing.
  if (JSON.stringify(before.parameters) !== JSON.stringify(after.parameters))
    patch.parameters = after.parameters ?? null;
  if (draft.model.trim() !== initial.model.trim()) patch.model = draft.model.trim();
  if (draft.fallbacks.join('\n') !== initial.fallbacks.join('\n'))
    patch.fallbacks = draft.fallbacks.length ? draft.fallbacks : null;
  if (draft.makeDefault && !initial.makeDefault) patch.default = true;
  return patch as Schema['PatchProfileRequest'];
}

export interface AccountDraft {
  name: string;
  backend: string;
  base_url: string;
  api_key: string;
  client_id: string;
  oauth_token_url: string;
  interleaved_thinking: string;
  prompt_cache_key: string;
  stream_usage: string;
  max_tool_name_bytes: string;
}
export function createAccountBody(draft: AccountDraft): Schema['CreateAccountRequest'] {
  const reads = (key: keyof AccountDraft) =>
    Boolean(draft[key].trim()) && readsAccountKey(draft.backend, key);
  const optional = (key: 'base_url' | 'client_id' | 'oauth_token_url') =>
    reads(key) ? { [key]: draft[key].trim() } : {};
  const toggle = (key: 'interleaved_thinking' | 'prompt_cache_key' | 'stream_usage') =>
    reads(key) ? { [key]: draft[key] === 'true' } : {};
  return {
    name: draft.name.trim(),
    backend: draft.backend,
    ...optional('base_url'),
    ...optional('client_id'),
    ...optional('oauth_token_url'),
    ...toggle('interleaved_thinking'),
    ...toggle('prompt_cache_key'),
    ...toggle('stream_usage'),
    ...(reads('max_tool_name_bytes')
      ? { max_tool_name_bytes: Number(draft.max_tool_name_bytes) }
      : {}),
    ...(isSubscription(draft.backend) ? {} : { api_key: draft.api_key.trim() }),
  };
}

/** An account and the profiles that run on it. */
export interface ProviderGroup {
  name: string;
  /** Absent where the account list does not name it: without config:r, or not configured. */
  account?: Schema['AccountView'];
  backend: string | null | undefined;
  profiles: Schema['ProfileView'][];
}
/**
 * Profiles under their accounts, in the order they were put in; an account or profile the order
 * does not name follows, in Meka's order, and an account only a profile names comes after those.
 */
export function providerGroups(
  accounts: Schema['AccountView'][] | undefined,
  profiles: Schema['ProfileView'][],
  order: ProviderOrder = { accounts: [], profiles: [] },
): ProviderGroup[] {
  const groups = new Map<string, ProviderGroup>(
    (accounts ?? []).map((account) => [
      account.name,
      { name: account.name, account, backend: account.backend, profiles: [] },
    ]),
  );
  for (const profile of ranked(profiles, order.profiles)) {
    const group = groups.get(profile.account) ?? {
      name: profile.account,
      backend: profile.backend,
      profiles: [],
    };
    group.profiles.push(profile);
    groups.set(profile.account, group);
  }
  return ranked([...groups.values()], order.accounts);
}
/**
 * A profile's name as a list that holds words alone shows it: Meka's default, the one a session
 * gets when it names none, with the asterisk a list that draws its rows marks it by.
 */
export function profileLabel(profile: Schema['ProfileView']) {
  return profile.default ? `${profile.name}*` : profile.name;
}
/**
 * What a profile's row says on a closer look, in a list a session's profile is picked from: its
 * model, and on a line of its own below it that it is the default, or how to make it one where
 * `settable` says the list can.
 */
export function profileHint(profile: Schema['ProfileView'], settable: boolean) {
  const note = profile.default
    ? 'Default'
    : settable
      ? 'Shift-click makes it the default'
      : undefined;
  return [profile.model, note].filter(Boolean).join('\n') || undefined;
}
/** Those `order` names first, as it has them, then the rest as they were. */
function ranked<T extends { name: string }>(items: T[], order: readonly string[]): T[] {
  const rank = new Map(order.map((name, index) => [name, index]));
  const place = (item: T) => rank.get(item.name) ?? order.length;
  return [...items].sort((a, b) => place(a) - place(b));
}
/** The order with `from` renamed to `to`, so a renamed account or profile keeps its place. */
export function renameInOrder(
  order: ProviderOrder,
  kind: keyof ProviderOrder,
  from: string,
  to: string,
): ProviderOrder {
  return { ...order, [kind]: order[kind].map((name) => (name === from ? to : name)) };
}
