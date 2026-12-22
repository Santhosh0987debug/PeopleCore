import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/auth-provider';
import { PublicOnlyRoute, RequireAuth } from './auth/auth-routes';
import { AppErrorBoundary } from './components/app-error-boundary';
import { AppShell } from './components/layout/app-shell';
import { PermissionGate } from './components/organization/permission-gate';
import { ToastProvider } from './components/ui/toast';
import { DesignSystemPage } from './pages/design-system-page';
import { AttendanceCorrectionDetailPage } from './pages/attendance/attendance-correction-detail-page';
import { AttendanceCorrectionsPage } from './pages/attendance/attendance-corrections-page';
import { AttendanceEmployeePage } from './pages/attendance/attendance-employee-page';
import { AttendanceHistoryPage } from './pages/attendance/attendance-history-page';
import { AttendanceHolidaysPage } from './pages/attendance/attendance-holidays-page';
import { AttendanceLayout } from './pages/attendance/attendance-layout';
import { AttendanceOverviewPage } from './pages/attendance/attendance-overview-page';
import { AttendancePolicyPage } from './pages/attendance/attendance-policy-page';
import { AttendanceRecordDetailPage } from './pages/attendance/attendance-record-detail-page';
import { AttendanceScheduleDetailPage } from './pages/attendance/attendance-schedule-detail-page';
import { AttendanceSchedulesPage } from './pages/attendance/attendance-schedules-page';
import { LoginPage } from './pages/login-page';
import { LeaveAssignmentsPage } from './pages/leave/leave-assignments-page';
import { LeaveInboxPage } from './pages/leave/leave-inbox-page';
import { LeaveLayout } from './pages/leave/leave-layout';
import { LeaveMyBalancesPage } from './pages/leave/leave-my-balances-page';
import { LeaveMyRequestsPage } from './pages/leave/leave-my-requests-page';
import { LeaveNewRequestPage } from './pages/leave/leave-new-request-page';
import { LeaveOverviewPage } from './pages/leave/leave-overview-page';
import { LeavePoliciesPage } from './pages/leave/leave-policies-page';
import { LeavePolicyDetailPage } from './pages/leave/leave-policy-detail-page';
import { LeaveReportsPage } from './pages/leave/leave-reports-page';
import { LeaveRequestDetailPage } from './pages/leave/leave-request-detail-page';
import { LeaveTeamPage } from './pages/leave/leave-team-page';
import { LeaveTypesPage } from './pages/leave/leave-types-page';
import { MemberDetailPage } from './pages/organization/member-detail-page';
import { CompensationsPage } from './pages/payroll/compensations-page';
import { PayrollLayout } from './pages/payroll/payroll-layout';
import { PayrollOverviewPage } from './pages/payroll/payroll-overview-page';
import { PayrollPolicyPage } from './pages/payroll/payroll-policy-page';
import { PayrollReportsPage } from './pages/payroll/payroll-reports-page';
import { PayrollRunDetailPage } from './pages/payroll/payroll-run-detail-page';
import { PayrollRunsPage } from './pages/payroll/payroll-runs-page';
import { PayslipDetailPage } from './pages/payroll/payslip-detail-page';
import { PayslipsPage } from './pages/payroll/payslips-page';
import { SalaryStructureFormPage } from './pages/payroll/salary-structure-form-page';
import { SalaryStructuresPage } from './pages/payroll/salary-structures-page';
import { MembersPage } from './pages/organization/members-page';
import { OrganizationLayout } from './pages/organization/organization-layout';
import { OrganizationOverviewPage } from './pages/organization/organization-overview-page';
import { OrganizationSettingsPage } from './pages/organization/organization-settings-page';
import { RoleCreatePage } from './pages/organization/role-create-page';
import { RoleDetailPage } from './pages/organization/role-detail-page';
import { RolesPage } from './pages/organization/roles-page';
import { NotFoundPage } from './pages/not-found-page';
import { OverviewPage } from './pages/overview-page';
import { DepartmentsPage } from './pages/people/departments-page';
import { EmployeeCreatePage } from './pages/people/employee-create-page';
import { EmployeeDetailPage } from './pages/people/employee-detail-page';
import { EmployeeEditPage } from './pages/people/employee-edit-page';
import { EmployeesPage } from './pages/people/employees-page';
import { JobTitlesPage } from './pages/people/job-titles-page';
import { PeopleLayout } from './pages/people/people-layout';
import { RegisterPage } from './pages/register-page';

export function App() {
  return (
    <AppErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<PublicOnlyRoute />}>
                <Route path="login" element={<LoginPage />} />
                <Route path="register" element={<RegisterPage />} />
              </Route>

              <Route element={<RequireAuth />}>
                <Route element={<AppShell />}>
                  <Route index element={<OverviewPage />} />

                  <Route path="people" element={<PeopleLayout />}>
                    <Route
                      index
                      element={
                        <PermissionGate permission="employees.view">
                          <EmployeesPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="new"
                      element={
                        <PermissionGate permission="employees.create">
                          <EmployeeCreatePage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path=":employeeId"
                      element={
                        <PermissionGate permission="employees.view">
                          <EmployeeDetailPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path=":employeeId/edit"
                      element={
                        <PermissionGate permission="employees.update">
                          <EmployeeEditPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="departments"
                      element={
                        <PermissionGate permission="employees.view">
                          <DepartmentsPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="job-titles"
                      element={
                        <PermissionGate permission="employees.view">
                          <JobTitlesPage />
                        </PermissionGate>
                      }
                    />
                  </Route>

                  <Route path="organization" element={<OrganizationLayout />}>
                    <Route index element={<OrganizationOverviewPage />} />
                    <Route path="settings" element={<OrganizationSettingsPage />} />
                    <Route
                      path="members"
                      element={
                        <PermissionGate permission="members.view">
                          <MembersPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="members/:membershipId"
                      element={
                        <PermissionGate permission="members.view">
                          <MemberDetailPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="roles"
                      element={
                        <PermissionGate permission="roles.view">
                          <RolesPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="roles/new"
                      element={
                        <PermissionGate permission="roles.manage">
                          <RoleCreatePage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="roles/:roleId"
                      element={
                        <PermissionGate permission="roles.view">
                          <RoleDetailPage />
                        </PermissionGate>
                      }
                    />
                  </Route>

                  <Route path="attendance" element={<AttendanceLayout />}>
                    <Route
                      index
                      element={
                        <PermissionGate
                          permissions={[
                            'attendance.view',
                            'attendance.manage',
                            'attendance.self_view',
                            'attendance.self_check_in',
                          ]}
                        >
                          <AttendanceOverviewPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="history"
                      element={
                        <PermissionGate
                          permissions={['attendance.self_view', 'attendance.self_check_in']}
                        >
                          <AttendanceHistoryPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="records/:recordId"
                      element={
                        <PermissionGate permissions={['attendance.view', 'attendance.manage']}>
                          <AttendanceRecordDetailPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="employees/:employeeId"
                      element={
                        <PermissionGate permissions={['attendance.view', 'attendance.manage']}>
                          <AttendanceEmployeePage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="schedules"
                      element={
                        <PermissionGate permissions={['attendance.view', 'attendance.manage']}>
                          <AttendanceSchedulesPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="schedules/:scheduleId"
                      element={
                        <PermissionGate permissions={['attendance.view', 'attendance.manage']}>
                          <AttendanceScheduleDetailPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="holidays"
                      element={
                        <PermissionGate permissions={['attendance.view', 'attendance.manage']}>
                          <AttendanceHolidaysPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="corrections"
                      element={
                        <PermissionGate permission="attendance.manage">
                          <AttendanceCorrectionsPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="corrections/:correctionId"
                      element={
                        <PermissionGate permissions={['attendance.view', 'attendance.manage']}>
                          <AttendanceCorrectionDetailPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="policy"
                      element={
                        <PermissionGate permission="attendance.manage">
                          <AttendancePolicyPage />
                        </PermissionGate>
                      }
                    />
                  </Route>

                  <Route path="leave" element={<LeaveLayout />}>
                    <Route
                      index
                      element={
                        <PermissionGate
                          permissions={[
                            'leave.view',
                            'leave.manage',
                            'leave.types.manage',
                            'leave.policies.manage',
                            'leave.balances.view',
                            'leave.balances.adjust',
                            'leave.requests.view',
                            'leave.requests.create',
                            'leave.requests.approve',
                            'leave.requests.cancel',
                            'leave.reports.view',
                            'leave.self_view',
                            'leave.self_request',
                          ]}
                        >
                          <LeaveOverviewPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="new"
                      element={
                        <PermissionGate permission="leave.self_request">
                          <LeaveNewRequestPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="requests"
                      element={
                        <PermissionGate permissions={['leave.self_view', 'leave.self_request']}>
                          <LeaveMyRequestsPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="requests/:requestId"
                      element={
                        <PermissionGate
                          permissions={[
                            'leave.self_view',
                            'leave.self_request',
                            'leave.requests.view',
                            'leave.view',
                            'leave.manage',
                            'leave.requests.approve',
                          ]}
                        >
                          <LeaveRequestDetailPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="balances"
                      element={
                        <PermissionGate permissions={['leave.self_view', 'leave.self_request']}>
                          <LeaveMyBalancesPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="inbox"
                      element={
                        <PermissionGate
                          permissions={[
                            'leave.requests.view',
                            'leave.requests.approve',
                            'leave.requests.create',
                            'leave.view',
                            'leave.manage',
                          ]}
                        >
                          <LeaveInboxPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="team"
                      element={
                        <PermissionGate
                          permissions={[
                            'leave.balances.view',
                            'leave.balances.adjust',
                            'leave.view',
                            'leave.manage',
                          ]}
                        >
                          <LeaveTeamPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="types"
                      element={
                        <PermissionGate
                          permissions={[
                            'leave.types.manage',
                            'leave.policies.manage',
                            'leave.view',
                            'leave.manage',
                          ]}
                        >
                          <LeaveTypesPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="policies"
                      element={
                        <PermissionGate
                          permissions={['leave.policies.manage', 'leave.view', 'leave.manage']}
                        >
                          <LeavePoliciesPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="policies/:policyId"
                      element={
                        <PermissionGate
                          permissions={['leave.policies.manage', 'leave.view', 'leave.manage']}
                        >
                          <LeavePolicyDetailPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="assignments"
                      element={
                        <PermissionGate
                          permissions={['leave.policies.manage', 'leave.view', 'leave.manage']}
                        >
                          <LeaveAssignmentsPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="reports"
                      element={
                        <PermissionGate permissions={['leave.reports.view', 'leave.manage']}>
                          <LeaveReportsPage />
                        </PermissionGate>
                      }
                    />
                  </Route>

                  <Route path="payroll" element={<PayrollLayout />}>
                    <Route
                      index
                      element={
                        <PermissionGate
                          permissions={[
                            'payroll.view',
                            'payroll.manage',
                            'payroll.process',
                            'payroll.review',
                            'payroll.approve',
                            'payroll.pay',
                            'payroll.reports.view',
                            'payroll.self_view',
                            'salary_structures.manage',
                            'employee_compensation.view',
                            'employee_compensation.manage',
                          ]}
                        >
                          <PayrollOverviewPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="salary-structures"
                      element={
                        <PermissionGate
                          permissions={[
                            'salary_structures.manage',
                            'payroll.view',
                            'payroll.manage',
                            'employee_compensation.view',
                            'employee_compensation.manage',
                          ]}
                        >
                          <SalaryStructuresPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="salary-structures/new"
                      element={
                        <PermissionGate permission="salary_structures.manage">
                          <SalaryStructureFormPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="salary-structures/:structureId"
                      element={
                        <PermissionGate
                          permissions={[
                            'salary_structures.manage',
                            'payroll.view',
                            'payroll.manage',
                            'employee_compensation.view',
                            'employee_compensation.manage',
                          ]}
                        >
                          <SalaryStructureFormPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="compensations"
                      element={
                        <PermissionGate
                          permissions={[
                            'employee_compensation.view',
                            'employee_compensation.manage',
                            'payroll.manage',
                          ]}
                        >
                          <CompensationsPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="runs"
                      element={
                        <PermissionGate
                          permissions={[
                            'payroll.view',
                            'payroll.manage',
                            'payroll.process',
                            'payroll.review',
                            'payroll.approve',
                            'payroll.pay',
                          ]}
                        >
                          <PayrollRunsPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="runs/:runId"
                      element={
                        <PermissionGate
                          permissions={[
                            'payroll.view',
                            'payroll.manage',
                            'payroll.process',
                            'payroll.review',
                            'payroll.approve',
                            'payroll.pay',
                          ]}
                        >
                          <PayrollRunDetailPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="payslips"
                      element={
                        <PermissionGate
                          permissions={[
                            'payroll.view',
                            'payroll.manage',
                            'payroll.process',
                            'payroll.review',
                            'payroll.approve',
                            'payroll.pay',
                          ]}
                        >
                          <PayslipsPage scope="admin" />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="payslips/:payslipId"
                      element={
                        <PermissionGate
                          permissions={[
                            'payroll.view',
                            'payroll.manage',
                            'payroll.process',
                            'payroll.review',
                            'payroll.approve',
                            'payroll.pay',
                          ]}
                        >
                          <PayslipDetailPage scope="admin" />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="me/payslips"
                      element={
                        <PermissionGate permission="payroll.self_view">
                          <PayslipsPage scope="self" />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="me/payslips/:payslipId"
                      element={
                        <PermissionGate permission="payroll.self_view">
                          <PayslipDetailPage scope="self" />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="reports"
                      element={
                        <PermissionGate permissions={['payroll.reports.view', 'payroll.manage']}>
                          <PayrollReportsPage />
                        </PermissionGate>
                      }
                    />
                    <Route
                      path="policy"
                      element={
                        <PermissionGate
                          permissions={[
                            'payroll.manage',
                            'payroll.view',
                            'payroll.process',
                            'salary_structures.manage',
                            'employee_compensation.view',
                            'employee_compensation.manage',
                            'payroll.reports.view',
                          ]}
                        >
                          <PayrollPolicyPage />
                        </PermissionGate>
                      }
                    />
                  </Route>

                  <Route path="design" element={<DesignSystemPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </AppErrorBoundary>
  );
}
