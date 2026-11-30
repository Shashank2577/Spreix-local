import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as links from '@/native/web-links';
import { LinkInterceptor } from '@/app-shell/LinkInterceptor';

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}
const setup = (anchor: React.ReactNode) =>
  render(
    <MemoryRouter initialEntries={['/v2/home']}>
      <LinkInterceptor />
      <Where />
      {anchor}
    </MemoryRouter>,
  );

afterEach(() => vi.restoreAllMocks());

describe('LinkInterceptor', () => {
  it('turns a raw /v2 anchor into in-app navigation', () => {
    setup(<a href="/v2/recordings/r1">go</a>);
    fireEvent.click(screen.getByText('go'));
    expect(screen.getByTestId('where').textContent).toBe('/v2/recordings/r1');
  });
  it('maps the bare /v2 to /v2/home', () => {
    setup(<a href="/v2">lib</a>);
    fireEvent.click(screen.getByText('lib'));
    expect(screen.getByTestId('where').textContent).toBe('/v2/home');
  });
  it('sends non-/v2 root-relative paths to spreixNavigate and does not navigate in-app', () => {
    const nav = vi.spyOn(links, 'spreixNavigate').mockImplementation(() => {});
    setup(<a href="/api/docs/openapi" target="_self">docs</a>);
    fireEvent.click(screen.getByText('docs'));
    expect(nav).toHaveBeenCalledWith('/api/docs/openapi');
    expect(screen.getByTestId('where').textContent).toBe('/v2/home');
  });
  it('leaves absolute URLs, new-tab links, downloads and modified clicks alone', () => {
    const nav = vi.spyOn(links, 'spreixNavigate').mockImplementation(() => {});
    setup(
      <>
        <a href="https://example.test/x" onClick={(e) => e.preventDefault()}>abs</a>
        <a href="/v2/tasks" target="_blank" onClick={(e) => e.preventDefault()}>blank</a>
        <a href="/v2/tasks" download onClick={(e) => e.preventDefault()}>dl</a>
        <a href="/v2/tasks" onClick={(e) => e.preventDefault()}>mod</a>
      </>,
    );
    fireEvent.click(screen.getByText('abs'));
    fireEvent.click(screen.getByText('blank'));
    fireEvent.click(screen.getByText('dl'));
    fireEvent.click(screen.getByText('mod'), { metaKey: true });
    expect(nav).not.toHaveBeenCalled();
    expect(screen.getByTestId('where').textContent).toBe('/v2/home');
  });
});
