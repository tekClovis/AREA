import { messages } from '@area/shared';
import { Text, View } from 'react-native';

export default function Home() {
  return (
    <View>
      <Text>{messages.en.app.name}</Text>
    </View>
  );
}
