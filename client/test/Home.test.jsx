import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from '../src/screens/Home.jsx';

const renderAs = (role) => render(<MemoryRouter><Home user={{ id: 'u', name: 'X', role }} /></MemoryRouter>);

test('assistant não vê New packing list', () => {
  renderAs('assistant');
  expect(screen.getByRole('link', { name: /Build pallets/ })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /New packing list/ })).toBeNull();
  expect(screen.queryByRole('link', { name: /Settings/ })).toBeNull();
});

test('manager vê criar, revisão final e histórico', () => {
  renderAs('manager');
  for (const n of [/New packing list/, /Final review/, /History/]) expect(screen.getByRole('link', { name: n })).toBeInTheDocument();
});

test('checker vê só a conferência e o histórico', () => {
  renderAs('checker');
  expect(screen.getByRole('link', { name: /Check pallets/ })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Build pallets/ })).toBeNull();
});

test('admin vê Settings', () => {
  renderAs('admin');
  expect(screen.getByRole('link', { name: /Settings/ })).toBeInTheDocument();
});
