import { useLocalSearchParams } from 'expo-router';
import { RunScreen } from '../../../../src/features/runs/run-screen.tsx';

export default function WorkflowRun() {
  const { id, runId } = useLocalSearchParams<{ id: string; runId: string }>();
  return <RunScreen workflowId={id} runId={runId} />;
}
