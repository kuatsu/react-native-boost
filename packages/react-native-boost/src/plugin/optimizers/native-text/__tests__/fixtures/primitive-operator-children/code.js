import { Text, View } from 'react-native';
<View>
  <Text>{count + 1}</Text>
  <Text>{'@' + mention}</Text>
  <Text>{total - used}</Text>
  <Text>{!flag}</Text>
  <Text>{typeof value}</Text>
  <Text>{first > second}</Text>
  <Text>{loading && 'Loading'}</Text>
  <Text>
    {null}
    {undefined}
    {true}
    {10n}
    {/* comment */}
  </Text>
  <Text>{label || 'None'}</Text>
  <Text>{label ?? 'None'}</Text>
  <Text>{visible && <Icon />}</Text>
</View>;
