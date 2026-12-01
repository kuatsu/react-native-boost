import { Text, View } from 'react-native';
const percent = (value) => `${value}%`;
function plural(count) {
  if (count === 1) return 'item';
  return 'items';
}
function maybe(value) {
  if (value) return value.length + 1;
}
function icon() {
  return <Icon />;
}
function passthrough(value) {
  return value;
}
async function load() {
  return 'loaded';
}
let format = () => 'formatted';
format = other;
const recursive = () => recursive();
<View>
  <Text>{percent(100)}</Text>
  <Text>{plural(count)}</Text>
  <Text>{maybe(value)}</Text>
  <Text>{String(value)}</Text>
  <Text>{icon()}</Text>
  <Text>{passthrough(value)}</Text>
  <Text>{load()}</Text>
  <Text>{format()}</Text>
  <Text>{recursive()}</Text>
  <Text>{imported.format(value)}</Text>
</View>;
function Shadowed({ String }) {
  return (
    <View>
      <Text>{String(value)}</Text>
    </View>
  );
}
