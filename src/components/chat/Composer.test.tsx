import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Composer } from './Composer';
import { useChatStore } from '@/store/useChatStore';

beforeEach(() => {
  useChatStore.setState({
    conversations: [],
    activeConversationId: null,
    messagesByConv: {},
    streamingMessageId: null,
    abortController: null,
  });
});

describe('Composer', () => {
  it('Enter sends, Shift+Enter inserts newline', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    useChatStore.setState({ sendMessage: send } as Partial<
      ReturnType<typeof useChatStore.getState>
    >);
    const user = userEvent.setup();
    render(<Composer />);
    const ta = screen.getByPlaceholderText('发送消息给 Pencil') as HTMLTextAreaElement;
    await user.type(ta, 'hello');
    await user.keyboard('{Enter}');
    expect(send).toHaveBeenCalledWith('hello');
    await user.type(ta, 'a{Shift>}{Enter}{/Shift}b');
    expect(ta.value).toContain('\n');
  });

  it('does not send during IME composition', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    useChatStore.setState({ sendMessage: send } as Partial<
      ReturnType<typeof useChatStore.getState>
    >);
    const user = userEvent.setup();
    render(<Composer />);
    const ta = screen.getByPlaceholderText('发送消息给 Pencil');
    await user.click(ta);
    fireEvent.compositionStart(ta);
    await user.type(ta, '你');
    await user.keyboard('{Enter}');
    expect(send).not.toHaveBeenCalled();
  });
});
