using GlobalHireLite.Api.Contracts;
using GlobalHireLite.Api.Domain;
using Xunit;

namespace GlobalHireLite.Api.Tests;

public sealed class PayrollCompletenessTests
{
    [Fact]
    public void CalculateFailsWholeRunWhenAnActiveWorkerHasNoCountryRule()
    {
        var (store, _, payroll) = TestServices.CreatePayrollServices();
        var actor = store.Users.First(user => user.Id == "user-admin");
        store.Workers.Add(new Worker
        {
            Id = "worker-kai",
            OrganizationId = "org-acme",
            FirstName = "Kai",
            LastName = "Nguyen",
            Email = "kai.nguyen@example.com",
            CountryCode = "ca", // stored exactly as typed by the onboarding form
            JobTitle = "Designer",
            Department = "Creative",
            EmploymentType = EmploymentType.FULL_TIME,
            Status = WorkerStatus.ACTIVE,
            StartDate = new DateOnly(2026, 1, 1)
        });
        store.Employments.Add(new Employment
        {
            WorkerId = "worker-kai",
            SalaryAmount = 6_900m,
            SalaryCurrency = "CAD",
            EmploymentType = EmploymentType.FULL_TIME,
            StartDate = new DateOnly(2026, 1, 1),
            ContractStatus = ContractStatus.SIGNED
        });
        var (run, _) = payroll.Create(actor, new CreatePayrollRunRequest("org-acme", new DateOnly(2026, 6, 1), new DateOnly(2026, 6, 30), "USD"));

        var (_, error) = payroll.Calculate(actor, run!.Id);

        Assert.Equal("Missing country rule for ca", error);
        Assert.Equal(PayrollRunStatus.DRAFT, run.Status);
        Assert.Empty(store.PayrollItems.Where(item => item.PayrollRunId == run.Id));
    }

    [Fact]
    public void CreateStoresCanonicalUpperCaseCountryCode()
    {
        var (store, workers) = TestServices.CreateWorkerServices();
        var actor = store.Users.First(user => user.Id == "user-admin");

        var (created, error) = workers.Create(actor, new CreateWorkerRequest(
            "Kai", "Nguyen", "kai@example.com", "ca", "Designer", "Creative", EmploymentType.FULL_TIME,
            new DateOnly(2026, 6, 1), 6_900m, "CAD", null, "org-acme"));

        Assert.Null(error);
        Assert.Equal("CA", created!.CountryCode);
    }
}
