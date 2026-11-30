import { AnalyticsService } from '../../../../../services/analytics.service';
import { Component, OnInit, Inject, inject } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-sip-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sip-calculator.html',
  styleUrls: ['./sip-calculator.css']
})
export class SipCalculator implements OnInit {
  private readonly analytics = inject(AnalyticsService);

  monthlyInvestment: number | null = 5000;
  expectedReturnRate: number | null = 12;
  timePeriod: number | null = 10;

  investedAmount: number | null = null;
  estReturns: number | null = null;
  totalValue: number | null = null;

  constructor(
    @Inject(DOCUMENT) private document: Document
  ) {}

  ngOnInit(): void {
    this.calculateSip();
  }

  calculateSip(track = false): void {
    if (
      this.monthlyInvestment === null || isNaN(this.monthlyInvestment) || this.monthlyInvestment <= 0 ||
      this.expectedReturnRate === null || isNaN(this.expectedReturnRate) || this.expectedReturnRate < 0 ||
      this.timePeriod === null || isNaN(this.timePeriod) || this.timePeriod <= 0
    ) {
      this.investedAmount = null;
      this.estReturns = null;
      this.totalValue = null;
      return;
    }

    const P = this.monthlyInvestment;
    const i = (this.expectedReturnRate / 100) / 12;
    const n = this.timePeriod * 12;

    const futureValue = i === 0 ? P * n : P * Math.expm1(n * Math.log1p(i)) / i * (1 + i);
    const invested = P * n;

    this.investedAmount = Math.round(invested);
    this.totalValue = Math.round(futureValue);
    this.estReturns = Math.round(futureValue - invested);
    if (track) this.analytics.trackCalculatorUsage();
  }
}
