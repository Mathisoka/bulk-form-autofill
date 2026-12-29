const form = document.getElementById('customer-form');
const body = document.getElementById('records-body');
const count = document.getElementById('record-count');
const empty = document.getElementById('empty');
const status = document.getElementById('form-status');
const customers = [];

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  const customer = {
    name: data.get('full_name'),
    email: data.get('email'),
    company: data.get('company'),
    country: data.get('country'),
    plan: data.get('plan'),
    active: data.get('active') === 'yes' ? 'Yes' : 'No',
    notes: data.get('notes'),
  };
  customers.push(customer);
  const row = document.createElement('tr');
  Object.values(customer).forEach((value) => {
    const cell = document.createElement('td');
    cell.textContent = value;
    row.append(cell);
  });
  body.append(row);
  count.textContent = `${customers.length} record${customers.length === 1 ? '' : 's'}`;
  empty.hidden = true;
  status.textContent = `${customer.name} added locally.`;
  form.reset();
  document.dispatchEvent(new CustomEvent('demo:customer-added', { detail: customer }));
});
