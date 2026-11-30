import { NativeText as _UnistylesNativeText } from 'react-native-unistyles/components/native/NativeText';
import { getDefaultTextAccessible as _getDefaultTextAccessible } from 'react-native-boost/runtime';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
const styles = StyleSheet.create({
  text: {
    variants: {
      size: {
        large: {
          fontSize: 32,
        },
      },
    },
  },
});
function Title({ size }) {
  const variantStyles = styles.useVariants({
    size,
  });
  return (
    <View>
      <_UnistylesNativeText
        style={variantStyles.text}
        allowFontScaling={true}
        ellipsizeMode={'tail'}
        accessible={_getDefaultTextAccessible()}>
        Hello
      </_UnistylesNativeText>
    </View>
  );
}
