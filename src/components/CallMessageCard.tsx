import React from 'react';
import { Chips, FieldBox, FormCard } from './FormCard';

const QUICK: Record<string, string> = {
  'Call me back': 'Please call me back',
  'Running late': "I'm running late",
  'Can we talk?': 'Can we talk?',
  Urgent: "It's urgent, please call me back",
};

/** "What would you like to say?": the card shown before a manual call is placed. */
export function CallMessageCard({
  visible,
  message,
  onChange,
  onClose,
  onCall,
  calling,
  error,
}: {
  visible: boolean;
  message: string;
  onChange: (next: string) => void;
  onClose: () => void;
  onCall: () => void;
  calling: boolean;
  error: string | null;
}) {
  return (
    <FormCard
      visible={visible}
      icon="message-circle"
      title="What would you like to say?"
      subtitle="Your note will be sent with the call"
      onClose={onClose}
      onSubmit={onCall}
      submitLabel={calling ? 'Calling…' : 'Call'}
      submitIcon="phone"
      disabled={calling || !message.trim()}
      error={error}
    >
      <FieldBox
        label="Message"
        voice
        value={message}
        onChangeText={onChange}
        placeholder="Please call me back at 7 PM"
        multiline
        maxLength={500}
      />
      <Chips items={Object.keys(QUICK)} onPick={(label) => onChange(QUICK[label])} spread />
    </FormCard>
  );
}
