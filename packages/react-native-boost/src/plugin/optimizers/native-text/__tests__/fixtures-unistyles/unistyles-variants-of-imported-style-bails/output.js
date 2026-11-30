import { Text, View } from 'react-native';
import { styles } from './styles';
function Title({ size }) {
  const variantStyles = styles.useVariants({
    size,
  });
  return (
    <View>
      <Text style={variantStyles.text}>Hello</Text>
    </View>
  );
}
