import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { CurrencyInputComponent } from './currency-input.component';
import { DateInputComponent } from './date-input.component';

@Component({
  imports: [ReactiveFormsModule, CurrencyInputComponent, DateInputComponent],
  template: `<ui-currency-input [formControl]="money" /><ui-date-input [formControl]="date" />`,
})
class HostComponent {
  money = new FormControl<number | null>(null);
  date = new FormControl<string | null>(null);
}

describe('form inputs', () => {
  it('currency input converts typed digits into a numeric model', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('ui-currency-input input') as HTMLInputElement;
    input.value = '123456';
    input.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.money.value).toBe(1234.56);
    expect(input.value.replace(/\u00a0/g, ' ')).toBe('R$ 1.234,56');
  });

  it('date input masks dd/mm/aaaa and emits ISO', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('ui-date-input input[type="text"]') as HTMLInputElement;
    input.value = '15032026';
    input.dispatchEvent(new Event('input'));
    expect(input.value).toBe('15/03/2026');
    expect(fixture.componentInstance.date.value).toBe('2026-03-15');
  });

  it('date input flags impossible dates as invalid', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('ui-date-input input[type="text"]') as HTMLInputElement;
    input.value = '31022026';
    input.dispatchEvent(new Event('input'));
    fixture.componentInstance.date.updateValueAndValidity();
    expect(fixture.componentInstance.date.errors).toEqual({ date: true });
  });
});
