import { Text, View } from 'react-native';
<View>
  <Text>{props.label}</Text>
  <Text key="greeting">Hello {user.name}!</Text>
  <Text>{t('title')}</Text>
</View>;
