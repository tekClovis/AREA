import '@xyflow/react/dist/style.css';
import {
  useGetCatalog,
  useGetWorkflow,
  type CatalogDtoOutput,
  type Language,
} from '@area/shared';
import {
  ActionIcon,
  Anchor,
  Box,
  Button,
  Grid,
  Group,
  Loader,
  Stack,
  Text,
  TextInput,
  useComputedColorScheme,
} from '@mantine/core';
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
  useState,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { FormError } from '../auth/form-error.tsx';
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
}: {
  nodes: DefNode[];
  setNodes: Dispatch<SetStateAction<DefNode[]>>;
  selected: string | null;
  setSelected: Dispatch<SetStateAction<string | null>>;
  catalog: CatalogDtoOutput | undefined;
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
        triggerGroups,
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

function Editor({ name, initial }: { name: string; initial: DefNode[] }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(name);
  // The definition is the only state; the canvas and the panel both edit it.
  const [nodes, setNodes] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const catalog = useGetCatalog({ query: { staleTime: Infinity } }).data?.data;
  return (
    <Stack gap="md">
      <Group gap="sm" align="flex-end">
        <TextInput
          label={t('builder.name')}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          style={{ flex: '1 1 240px' }}
        />
        <Button component={Link} to="/" variant="outline">
          {t('builder.discard')}
        </Button>
      </Group>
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
  return <Editor key={id} name={name} initial={nodes} />;
}

// Build a workflow on a canvas with a settings panel (mock "builder"). Saving: #73.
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
