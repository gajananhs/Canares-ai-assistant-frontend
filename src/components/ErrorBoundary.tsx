import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { Text } from './Text';
import { Button, Card, H2 } from './ui';
import { colors, spacing, type } from '../theme';

interface Props {
  children: React.ReactNode;
}
interface State {
  error: Error | null;
}

/**
 * A render error in one screen should not blank the whole app. Catches it,
 * shows the message, and lets the user retry rather than reload.
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('Unhandled render error:', error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.content}>
        <Card>
          <H2>Something broke on this screen</H2>
          <Text style={styles.message}>{error.message}</Text>
          <Button title="Try again" onPress={() => this.setState({ error: null })} />
        </Card>
      </ScrollView>
    );
  }
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  message: { ...type.small, color: colors.textMuted, marginBottom: spacing.lg },
});
