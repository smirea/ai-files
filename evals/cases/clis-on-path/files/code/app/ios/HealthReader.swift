import HealthKit

/// Reads the day's samples from Apple Health and hands them to the uploader.
struct HealthReader {
	let store = HKHealthStore()

	static let readTypes: Set<HKObjectType> = [
		HKCategoryType(.sleepAnalysis),
		HKQuantityType(.stepCount),
	]

	func requestAccess() async throws {
		try await store.requestAuthorization(toShare: [], read: Self.readTypes)
	}

	func sleep(on day: DateInterval) async throws -> [HKCategorySample] {
		let query = HKSampleQueryDescriptor(
			predicates: [.categorySample(type: HKCategoryType(.sleepAnalysis), predicate: HKQuery.predicateForSamples(withStart: day.start, end: day.end))],
			sortDescriptors: [SortDescriptor(\.startDate)]
		)
		return try await query.result(for: store)
	}
}
