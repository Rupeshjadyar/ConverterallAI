import { AnalyticsService } from '../../../../../services/analytics.service';
import { Component, OnInit, Inject, inject } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-age-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './age-calculator.html',
  styleUrls: ['./age-calculator.css']
})
export class AgeCalculator implements OnInit {
  private readonly analytics = inject(AnalyticsService);

  birthDate: string = '';
  referenceDate: string = new Date().toISOString().split('T')[0];

  years: number | null = null;
  months: number | null = null;
  days: number | null = null;
  nextBirthdayMonths: number | null = null;
  nextBirthdayDays: number | null = null;
  totalMonths: number | null = null;
  totalWeeks: number | null = null;
  totalDays: number | null = null;
  totalHours: number | null = null;
  totalMinutes: number | null = null;

  constructor(
    @Inject(DOCUMENT) private document: Document
  ) {}

  ngOnInit(): void {
    // Set default birthdate to 25 years ago
    const defaultDate = new Date();
    defaultDate.setFullYear(defaultDate.getFullYear() - 25);
    this.birthDate = defaultDate.toISOString().split('T')[0];
    this.calculateAge();
  }

  calculateAge(track = false): void {
    if (!this.birthDate || !this.referenceDate) {
      this.resetResults();
      return;
    }

    const birth = new Date(this.birthDate);
    const ref = new Date(this.referenceDate);

    if (!Number.isFinite(birth.getTime()) || !Number.isFinite(ref.getTime()) || birth > ref) {
      this.resetResults();
      return;
    }

    const dayMs = 86_400_000;
    let months = (ref.getUTCFullYear() - birth.getUTCFullYear()) * 12
      + ref.getUTCMonth() - birth.getUTCMonth();
    let anniversary = this.addCalendarMonths(birth, months);
    if (anniversary > ref) {
      anniversary = this.addCalendarMonths(birth, --months);
    }

    this.years = Math.floor(months / 12);
    this.months = months % 12;
    this.days = (ref.getTime() - anniversary.getTime()) / dayMs;
    this.totalDays = (ref.getTime() - birth.getTime()) / dayMs;
    this.totalMonths = months;
    this.totalWeeks = Math.floor(this.totalDays / 7);
    this.totalHours = this.totalDays * 24;
    this.totalMinutes = this.totalHours * 60;

    let nextBirthday = this.addCalendarMonths(birth, (ref.getUTCFullYear() - birth.getUTCFullYear()) * 12);
    if (nextBirthday < ref) {
      nextBirthday = this.addCalendarMonths(birth, (ref.getUTCFullYear() - birth.getUTCFullYear() + 1) * 12);
    }
    let remainingMonths = (nextBirthday.getUTCFullYear() - ref.getUTCFullYear()) * 12
      + nextBirthday.getUTCMonth() - ref.getUTCMonth();
    if (this.addCalendarMonths(ref, remainingMonths) > nextBirthday) remainingMonths--;
    const remainingDays = nextBirthday.getTime() - this.addCalendarMonths(ref, remainingMonths).getTime();
    this.nextBirthdayMonths = remainingMonths;
    this.nextBirthdayDays = remainingDays / dayMs;
    if (track) this.analytics.trackCalculatorUsage();
  }

  private addCalendarMonths(date: Date, months: number): Date {
    const result = new Date(date);
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + months + 1, 0);
    result.setUTCDate(Math.min(date.getUTCDate(), result.getUTCDate()));
    return result;
  }

  private resetResults(): void {
    this.years = null;
    this.months = null;
    this.days = null;
    this.nextBirthdayMonths = null;
    this.nextBirthdayDays = null;
    this.totalMonths = null;
    this.totalWeeks = null;
    this.totalDays = null;
    this.totalHours = null;
    this.totalMinutes = null;
  }
}
