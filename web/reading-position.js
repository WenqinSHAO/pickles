export function captureReadingPosition(container) {
  const bottom = container.scrollHeight - container.scrollTop - container.clientHeight < 60;
  const top = container.getBoundingClientRect().top;
  const blocks = [...container.querySelectorAll('.markdown > *, .proposition-note, .empty')];
  const anchor = (blocks.length ? blocks : [...container.children]).find(item => item.getBoundingClientRect().bottom > top);
  const offset = anchor ? anchor.getBoundingClientRect().top - top : 0;
  return () => {
    if (bottom) container.scrollTop = container.scrollHeight;
    else if (anchor && container.contains(anchor)) container.scrollTop += anchor.getBoundingClientRect().top - container.getBoundingClientRect().top - offset;
  };
}
