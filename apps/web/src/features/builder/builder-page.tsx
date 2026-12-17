import '@xyflow/react/dist/style.css';
import {
  getGetWorkflowQueryKey,
  getListWorkflowsQueryKey,
  useCreateWorkflow,
  useGetCatalog,
  useGetWorkflow,
  useUpdateWorkflow,
  type CatalogDtoOutput,
  type Language,
  type WorkflowDtoOutput,
} from '@area/shared';
import {
  ActionIcon,
  Alert,
  Anchor,
  Box,
  Button,
  Grid,
  Group,
  Loader,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
  useComputedColorScheme,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import {
  Background,
  BackgroundVariant,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge,
  type Node,
  type EdgeChangeset,
  type NodeChangeset,
} from '@xyflow/react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { FormError } from '../auth/form-error.tsx';
import { problemType, toFormProblem } from '../auth/problem.ts';
import { describeStep, menuGroups } from './catalog.ts';
import {
  addStep,
  canConnect,
  connect,
  disconnect,
  hasCondition,
  moveNode,
  removeNode,
  setTriggerType,
  type NewStep,
} from './edit.ts';
import {
  COLUMN,
  emptyDefinition,
  freeSlot,
  layout,
  links,
  outputs,
  ROW,
  type DefNode,
  type Handle,
} from './graph.ts';
import { problemText } from './problem-text.ts';
import {
  afterSave,
  isDirty,
  placeProblems,
  problemInputs,
  problemsOf,
  resolved,
  type Draft,
  type Problem,
} from './problems.ts';
import { SettingsPanel } from './settings-panel.tsx';
import {
  AddNode,
  StepNode,
  type AddNodeType,
  type StepNodeType,
} from './step-node.tsx';

const nodeTypes = { step: StepNode, add: AddNode };
type FlowNode = StepNodeType | AddNodeType;
const isHandle = (h: string | null | undefined): h is Handle =>
  h === 'next' || h === 'then' || h === 'else';
const ADD = 'add:';
const edgeStyle = { stroke: 'var(--area-ink)', strokeWidth: 1.5 };

// The mock's "− 100% +" control.
function Zoom() {
  const { t } = useTranslation();
  const { zoomIn, zoomOut } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <Group
      role="group"
      aria-label={t('builder.zoom')}
      gap={4}
      px={6}
      py={4}
      bg="var(--area-canvas)"
      style={{ border: '1px solid var(--area-ink)', borderRadius: 999 }}
    >
      <ActionIcon
        variant="subtle"
        color="var(--area-ink)"
        radius="xl"
        aria-label={t('builder.zoomOut')}
        onClick={() => void zoomOut()}
      >
        −
      </ActionIcon>
      <Text size="sm" fw={600} w={44} ta="center" aria-live="polite">
        {Math.round(zoom * 100)}%
      </Text>
      <ActionIcon
        variant="subtle"
        color="var(--area-ink)"
        radius="xl"
        aria-label={t('builder.zoomIn')}
        onClick={() => void zoomIn()}
      >
        +
      </ActionIcon>
    </Group>
  );
}

// The canvas: the definition is the only state, React Flow draws it (ADR 0006).
function Canvas({
  nodes,
  setNodes,
  selected,
  setSelected,
  catalog,
  problems,
}: {
  nodes: DefNode[];
  setNodes: Dispatch<SetStateAction<DefNode[]>>;
  selected: string | null;
  setSelected: Dispatch<SetStateAction<string | null>>;
  catalog: CatalogDtoOutput | undefined;
  problems: Problem[];
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const scheme = useComputedColorScheme('light');
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  // Delete and Backspace act on the canvas only: React Flow listens on the whole page, so
  // they would delete the selected step while a panel button has focus.
  const [focused, setFocused] = useState(false);
  const [measured, setMeasured] = useState<Record<string, Node['measured']>>(
    {},
  );

  const at = layout(nodes);
  const reactions = menuGroups(catalog, lang, 'reactions');
  const triggerGroups = menuGroups(catalog, lang, 'actions');
  const canAddCondition = !hasCondition(nodes);

  const steps: StepNodeType[] = nodes.map((node, i) => {
    const found = node.type
      ? describeStep(catalog, lang, node.type)
      : undefined;
    return {
      id: node.id,
      type: 'step',
      position: at[node.id] ?? { x: 0, y: 0 },
      selected: selected === node.id,
      deletable: node.id !== 'trigger',
      data: {
        node,
        number: i + 1,
        title:
          node.type === ''
            ? undefined
            : found
              ? `${found.service}: ${found.name}`
              : node.type,
        service: found?.service,
        serviceId: found?.serviceId,
        triggerGroups,
        problems: problemsOf(problems, node.id).length,
        onChooseTrigger: (type) =>
          setNodes((prev) => setTriggerType(prev, type)),
      },
    };
  });

  // A dashed "+ Add a step" under every free output, Else one column to the right.
  const placeholders: AddNodeType[] = [];
  const taken = Object.values(at);
  const edges: Edge[] = links(nodes).map(({ source, handle, target }) => ({
    id: `${source}:${handle}`,
    source,
    sourceHandle: handle,
    target,
    type: 'smoothstep',
    selected: selectedEdge === `${source}:${handle}`,
    style: {
      ...edgeStyle,
      strokeWidth: selectedEdge === `${source}:${handle}` ? 3 : 1.5,
    },
    label: handle === 'next' ? undefined : t(`builder.${handle}`),
  }));
  for (const node of nodes) {
    const from = at[node.id] ?? { x: 0, y: 0 };
    for (const [handle, target] of outputs(node)) {
      if (target !== null) continue;
      const id = `${ADD}${node.id}:${handle}`;
      const position = freeSlot(taken, {
        x: from.x + (handle === 'else' ? COLUMN : 0),
        y: from.y + ROW,
      });
      taken.push(position);
      placeholders.push({
        id,
        type: 'add',
        position,
        draggable: false,
        selectable: false,
        deletable: false,
        connectable: false,
        // Its button is the tab stop; the node itself would be a second, empty one.
        focusable: false,
        data: {
          groups: reactions,
          canAddCondition,
          onAdd: (step: NewStep) =>
            setNodes(
              (prev) =>
                addStep(prev, step, { source: node.id, handle }, position)
                  .nodes,
            ),
        },
      });
      edges.push({
        id,
        source: node.id,
        sourceHandle: handle,
        target: id,
        type: 'smoothstep',
        selectable: false,
        deletable: false,
        focusable: false,
        style: { ...edgeStyle, strokeDasharray: '4 4' },
        label: handle === 'next' ? undefined : t(`builder.${handle}`),
      });
    }
  }

  const toLink = (c: Connection | Edge) =>
    isHandle(c.sourceHandle) && !c.target.startsWith(ADD)
      ? { source: c.source, handle: c.sourceHandle, target: c.target }
      : undefined;

  // React Flow reports drags, selection and sizes as a changeset: apply it to what was
  // drawn, then keep what the definition owns (positions) and what React Flow measured.
  const drawn = [...steps, ...placeholders].map((n) => ({
    ...n,
    measured: measured[n.id],
  }));
  const onNodesChange = (changes: NodeChangeset<FlowNode>) => {
    const next = changes.applyTo(drawn);
    setMeasured(Object.fromEntries(next.map((n) => [n.id, n.measured])));
    for (const n of next) {
      if (n.type !== 'step') continue;
      const before = at[n.id];
      if (before?.x !== n.position.x || before.y !== n.position.y)
        setNodes((prev) => moveNode(prev, n.id, n.position));
    }
    const picked = next.find((n) => n.type === 'step' && n.selected);
    setSelected(picked?.id ?? null);
  };

  return (
    <Box
      role="region"
      aria-label={t('builder.canvas')}
      h={{ base: '60vh', md: 640 }}
      bg="var(--area-surface)"
      style={{ borderRadius: 'var(--mantine-radius-lg)', overflow: 'hidden' }}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <ReactFlow<FlowNode>
        nodes={drawn}
        edges={edges}
        nodeTypes={nodeTypes}
        forceColorMode={scheme}
        fitView
        fitViewOptions={{ maxZoom: 1 }}
        deleteKeyCode={focused ? ['Backspace', 'Delete'] : null}
        style={{ background: 'transparent' }}
        onNodesChange={onNodesChange}
        onEdgesChange={(changes: EdgeChangeset<Edge>) => {
          const picked = changes.applyTo(edges).find((e) => e.selected);
          setSelectedEdge(picked?.id ?? null);
        }}
        onNodesDelete={(deleted) =>
          setNodes((prev) =>
            deleted.reduce((acc, n) => removeNode(acc, n.id), prev),
          )
        }
        onEdgesDelete={(deleted) =>
          setNodes((prev) =>
            deleted.reduce(
              (acc, e) =>
                isHandle(e.sourceHandle)
                  ? disconnect(acc, e.source, e.sourceHandle)
                  : acc,
              prev,
            ),
          )
        }
        isValidConnection={(c) => {
          const link = toLink(c);
          return link !== undefined && canConnect(nodes, link);
        }}
        onConnect={(c) => {
          const link = toLink(c);
          if (link) setNodes((prev) => connect(prev, link));
        }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          color="var(--area-muted)"
        />
        <Panel position="bottom-right">
          <Zoom />
        </Panel>
      </ReactFlow>
    </Box>
  );
}

// The draft being edited, the copy last saved, and the problems of the last save (#73).
function Editor({
  id,
  name,
  initial,
}: {
  id?: string;
  name: string;
  initial: DefNode[];
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Language;
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(name);
  // The definition is the only state; the canvas and the panel both edit it.
  const [nodes, setNodes] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [saved, setSaved] = useState<Draft>({ name, nodes: initial });
  const [problems, setProblems] = useState<Problem[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  // A new workflow reopens here after its first save, with the notice in the history state.
  const [notice, setNotice] = useState(
    (location.state as { saved?: boolean } | null)?.saved === true,
  );
  const [tried, setTried] = useState(false);
  const catalog = useGetCatalog({ query: { staleTime: Infinity } }).data?.data;

  // An edit drops the problems placed on what it changed; the next save re-checks.
  const last = useRef<Draft>({ name, nodes: initial });
  useEffect(() => {
    const before = last.current;
    if (before.name === title && before.nodes === nodes) return;
    last.current = { name: title, nodes };
    setProblems((ps) => resolved(ps, before, { name: title, nodes }));
  }, [title, nodes]);

  const draft: Draft = { name: title, nodes };
  const onSaved = (
    { data }: { data: WorkflowDtoOutput },
    sent: { data: Draft },
  ) => {
    setProblems([]);
    setFailure(null);
    void queryClient.invalidateQueries({
      queryKey: getListWorkflowsQueryKey(),
    });
    // Reopening this workflow reads this cache entry (staleTime: Infinity): keep it current.
    queryClient.setQueryData(getGetWorkflowQueryKey(data.id), {
      data,
      status: 200,
      headers: new Headers(),
    });
    if (id === undefined) {
      void navigate(`/workflows/${data.id}`, {
        replace: true,
        state: { saved: true },
      });
      return;
    }
    // The server keeps only the params a node declares: show what it stored, unless
    // the user edited while the request was in flight.
    const next = afterSave(last.current, sent.data, {
      name: data.name,
      nodes: data.nodes,
    });
    setSaved(next.saved);
    setTitle(next.draft.name);
    setNodes(next.draft.nodes);
    setNotice(true);
  };
  // Placed against the nodes that were sent: the user may have edited since.
  const onFailed = (err: unknown, sent: { data: Draft }) => {
    setNotice(false);
    const info = (err as { info?: { errors?: unknown } } | null)?.info;
    const placed =
      problemType(err) === '/errors/validation'
        ? placeProblems(problemInputs(info?.errors), sent.data.nodes)
        : [];
    // Edits made while the request was in flight may already fix some of them.
    const open = resolved(placed, sent.data, last.current);
    if (placed.length > 0) {
      setProblems(open);
      // Everything it reported was edited meanwhile: say the save failed all the same.
      setFailure(open.length === 0 ? 'builder.saveAgain' : null);
      const first = open.find((p) => 'id' in p.where);
      if (first && 'id' in first.where) setSelected(first.where.id);
      return;
    }
    setProblems([]);
    setFailure(toFormProblem(err, []).root ?? 'errors.internal');
  };
  // Set before the request starts: a double click lands before `isPending` re-renders.
  const sending = useRef(false);
  const done = () => {
    sending.current = false;
  };
  const create = useCreateWorkflow({
    mutation: { onSuccess: onSaved, onError: onFailed, onSettled: done },
  });
  const update = useUpdateWorkflow({
    mutation: { onSuccess: onSaved, onError: onFailed, onSettled: done },
  });
  const saving = create.isPending || update.isPending;
  const save = () => {
    setTried(true);
    if (title.trim() === '' || sending.current) return;
    sending.current = true;
    const data = { name: title, nodes };
    if (id === undefined) create.mutate({ data });
    else update.mutate({ id, data });
  };

  const say = (p: Problem) =>
    problemText(
      p,
      nodes,
      catalog,
      lang,
      (k, o) => (o ? t(k, o) : t(k)),
      (k) => i18n.exists(k),
    );
  const nameProblem = problems.find((p) => p.where.kind === 'name');
  const nameError = nameProblem
    ? say(nameProblem).message
    : tried && title.trim() === ''
      ? t('builder.nameRequired')
      : undefined;

  return (
    <Stack gap="md">
      <Group gap="sm" align="flex-end">
        <TextInput
          label={t('builder.name')}
          value={title}
          error={nameError}
          onChange={(e) => setTitle(e.currentTarget.value)}
          style={{ flex: '1 1 240px' }}
        />
        <Button component={Link} to="/" variant="outline">
          {t('builder.discard')}
        </Button>
        <Button
          loading={saving}
          disabled={!isDirty(saved, draft) && id !== undefined}
          onClick={save}
        >
          {t('builder.save')}
        </Button>
      </Group>
      {notice && (
        <Alert
          variant="outline"
          color="var(--area-ink)"
          withCloseButton
          closeButtonLabel={t('builder.dismiss')}
          onClose={() => setNotice(false)}
        >
          {t('builder.saved')}
        </Alert>
      )}
      {failure !== null && <FormError>{t(failure)}</FormError>}
      {problems.length > 0 && (
        <FormError title={t('builder.notSaved', { count: problems.length })}>
          <Stack gap={4}>
            {problems.map((p, i) => {
              const { where, message, step } = say(p);
              const line = t('builder.problemLine', { where, message });
              return step === undefined ? (
                <Text key={i} size="sm">
                  {line}
                </Text>
              ) : (
                <UnstyledButton
                  key={i}
                  fz="sm"
                  td="underline"
                  ta="left"
                  onClick={() => setSelected(step)}
                >
                  {line}
                </UnstyledButton>
              );
            })}
          </Stack>
        </FormError>
      )}
      <Text size="sm" c="dimmed">
        {t('builder.hint')}
      </Text>
      <ReactFlowProvider>
        <Grid gap="lg">
          <Grid.Col span={{ base: 12, md: 8 }}>
            <Canvas
              nodes={nodes}
              setNodes={setNodes}
              selected={selected}
              setSelected={setSelected}
              catalog={catalog}
              problems={problems}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            <Box
              component="aside"
              aria-label={t('builder.settings')}
              p="lg"
              bg="var(--area-surface)"
              style={{ borderRadius: 'var(--mantine-radius-lg)' }}
            >
              {/* Fields sit on the surface colour by default (theme.ts); on this
                  surface panel they take the canvas colour, as in the mock. */}
              <Box
                style={
                  { '--area-surface': 'var(--area-canvas)' } as CSSProperties
                }
              >
                <SettingsPanel
                  nodes={nodes}
                  selected={selected}
                  catalog={catalog}
                  setNodes={setNodes}
                  onRemoved={() => setSelected(null)}
                  problems={problems}
                />
              </Box>
            </Box>
          </Grid.Col>
        </Grid>
      </ReactFlowProvider>
    </Stack>
  );
}

function Existing({ id }: { id: string }) {
  const { t } = useTranslation();
  // Read once: the editor keeps its own copy, so a later fetch could only lose edits.
  // A 400 (not a UUID) or 404 (gone, or someone else's) will not change: no retry;
  // network errors (no status) and 5xx are retried as usual.
  const workflow = useGetWorkflow(id, {
    query: {
      staleTime: Infinity,
      retry: (count, err) =>
        (err.status === undefined || err.status >= 500) && count < 3,
    },
  });
  if (workflow.data === undefined)
    return workflow.isError ? (
      <FormError>{t('builder.loadError')}</FormError>
    ) : (
      <Loader aria-label={t('builder.canvas')} />
    );
  const { name, nodes } = workflow.data.data;
  return <Editor key={id} id={id} name={name} initial={nodes} />;
}

// Build, then save, a workflow on a canvas with a settings panel (mock "builder").
export function BuilderPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  return (
    <Stack gap="lg" pt="xs">
      <Anchor
        component={Link}
        to="/"
        fw={600}
        c="var(--area-ink)"
        underline="always"
      >
        ‹ {t('builder.allWorkflows')}
      </Anchor>
      {id === undefined ? (
        <Editor name="" initial={emptyDefinition()} />
      ) : (
        <Existing id={id} />
      )}
    </Stack>
  );
}
