import { AnalyticsService } from '../../../../../services/analytics.service';
import { Component, OnInit, Inject, inject } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-loan-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './loan-calculator.html',
  styleUrls: ['./loan-calculator.css']
})
export class LoanCalculator implements OnInit {
  private readonly analytics = inject(AnalyticsService);

  loanAmount: number | null = 1000000;
  interestRate: number | null = 8.5;
  loanTenure: number | null = 15;

  monthlyEmi: number | null = null;
  totalInterest: number | null = null;
  totalPayment: number | null = null;

  constructor(
    @Inject(DOCUMENT) private document: Document
  ) {}

  ngOnInit(): void {
    this.calculateLoan();
  }

  calculateLoan(track = false): void {
    if (
      this.loanAmount === null || isNaN(this.loanAmount) || this.loanAmount <= 0 ||
      this.interestRate === null || isNaN(this.interestRate) || this.interestRate < 0 ||
      this.loanTenure === null || isNaN(this.loanTenure) || this.loanTenure <= 0
    ) {
      this.monthlyEmi = null;
      this.totalInterest = null;
      this.totalPayment = null;
      return;
    }

    const principal = this.loanAmount;
    const r = (this.interestRate / 12) / 100;
    const n = this.loanTenure * 12;

    const emi = r === 0 ? principal / n : principal * r / -Math.expm1(-n * Math.log1p(r));
    const payment = emi * n;

    this.monthlyEmi = Math.round(emi);
    this.totalPayment = Math.round(payment);
    this.totalInterest = Math.round(payment - principal);
    if (track) this.analytics.trackCalculatorUsage();
  }
}
