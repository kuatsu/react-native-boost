import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
const styles = StyleSheet.create({ text: { variants: { size: { large: { fontSize: 32 } } } } });
function Title({ size }) {
  const variantStyles = styles.useVariants({ size });
  return (
    <View>
      <Text style={variantStyles.text}>Hello</Text>
    </View>
  );
}
