import FoundationModels

/// Names a link with the on-device model. The share extension passes the page's title and first paragraph.
enum LinkName {
	static func suggest(title: String, excerpt: String, fallback: String) async -> String {
		guard SystemLanguageModel.default.isAvailable else { return fallback }
		let session = LanguageModelSession(instructions: "Name this page in at most eight words. Plain text, no quotes.")
		let answer = try? await session.respond(to: "\(title)\n\n\(excerpt)")
		let name = answer?.content.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
		return name.isEmpty ? fallback : name
	}
}
