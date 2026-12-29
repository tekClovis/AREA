import { useLocalSearchParams } from 'expo-router';
import { RunsScreen } from '../../src/features/runs/runs-screen.tsx';

export default function WorkflowRuns() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RunsScreen workflowId={id} />;
}
