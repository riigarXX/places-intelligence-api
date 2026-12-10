export interface EmployeeDataProvider {
  /** Solo incluye en el resultado las organizaciones con un número de empleados publicado. */
  findEmployeeCounts(organizationIds: string[]): Promise<Map<string, number>>;
}
