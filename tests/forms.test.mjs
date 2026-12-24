import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FormControl, FormGroup, Validators } from '../src/scripts/forms/reactive.js';

const { required, email, minLength, maxLength } = Validators;

test('validators name the rule that failed', () => {
  assert.equal(required('  '), 'required');
  assert.equal(required('a'), null);
  assert.equal(minLength(10)('short'), 'minlength');
  assert.equal(minLength(10)(''), null);
  assert.equal(maxLength(3)('long'), 'maxlength');
  for (const good of ['a@b.at', 'first.last+tag@mail.example.org']) assert.equal(email(good), null, good);
  for (const bad of ['a', 'a@b', 'a b@c.de', 'a@b.', '@b.de']) assert.equal(email(bad), 'email', bad);
});

test('an error stays quiet until the field was left', () => {
  const control = new FormControl('', [required, email]);
  assert.equal(control.valid, false);
  assert.equal(control.visibleError, null);
  control.markAsTouched();
  assert.equal(control.visibleError, 'required');
  control.setValue('nobody');
  assert.equal(control.visibleError, 'email');
  control.setValue('somebody@example.com');
  assert.equal(control.visibleError, null);
});

test('an answer of the server is shown until the value changes', () => {
  const group = new FormGroup({ email: new FormControl('a@b.at', [required, email]), name: new FormControl('') });
  assert.equal(group.valid, true);
  group.setErrors({ email: 'email', unknown: 'required' });
  assert.equal(group.controls.email.visibleError, 'email');
  assert.equal(group.firstInvalid, 'email');
  group.controls.email.setValue('b@b.at');
  assert.equal(group.controls.email.visibleError, null);
});
