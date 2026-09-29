using GlobalHireLite.Api.Contracts;
using GlobalHireLite.Api.Domain;
using Xunit;

namespace GlobalHireLite.Api.Tests;

public sealed class PayrollRecalculationGuardTests
{
    [Theory]
    [InlineData(PayrollRunStatus.CALCULATED)]
    [InlineData(PayrollRunStatus.APPROVED)]
    [InlineData(PayrollRunStatus.LOCKED)]
    public void CalculateIsOnlyAllowedFromDraft(PayrollRunStatus reached)
    {
        var (store, _, payroll) = TestServices.CreatePayrollServices();
        var actor = store.Users.First(user => user.Id == "user-admin");
        var sheet = store.Timesheets.Single();
        var (run, _) = payroll.Create(actor, new CreatePayrollRunRequest(
            "org-acme", sheet.WeekStartDate.AddDays(-1), sheet.WeekStartDate.AddDays(1), "USD"));
        payroll.Calculate(actor, run!.Id);
        if (reached is PayrollRunStatus.APPROVED or PayrollRunStatus.LOCKED) payroll.Approve(actor, run.Id);
        if (reached is PayrollRunStatus.LOCKED) payroll.Lock(actor, run.Id);
        var grossBefore = run.GrossTotal;

        // a late overtime approval lands after the run moved on
        store.Timesheets.Add(new Timesheet
        {
            WorkerId = "worker-maya",
            WeekStartDate = sheet.WeekStartDate,
            RegularHours = 0m,
            OvertimeHours = 10m,
            Status = TimesheetStatus.APPROVED
        });

        var (_, error) = payroll.Calculate(actor, run.Id);

        Assert.Equal("Payroll can only be calculated from DRAFT", error);
        Assert.Equal(reached, run.Status);
        Assert.Equal(grossBefore, run.GrossTotal);
    }
}
