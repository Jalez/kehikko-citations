Feature: Citations

  @UC-CITATIONS-1
  Scenario: I see the full bibliography
    Given three entries and a broken key exist
    When I open the document without picking parts
    Then I see all three entries and the broken key

  @UC-CITATIONS-2
  Scenario: I narrow references to a part
    Given the full bibliography is open
    When I pick the introduction
    Then only its cited entry remains

  @UC-CITATIONS-3
  Scenario: I keep an open reference while narrowing
    Given I am inspecting a methods entry
    When I pick the introduction
    Then the entry stays until I close it

  @UC-CITATIONS-4
  Scenario: I switch projects after choosing another document
    Given I selected document B by hand
    When I move to another project
    Then only its current document is requested

  @UC-CITATIONS-5
  Scenario: I learn why no documents appear
    Given the host can show the bibliography
    When I open it without a project
    Then the cover explains how to open a project

  @UC-CITATIONS-6
  Scenario: I recover from an unavailable server
    Given the server stops responding
    When I choose another document
    Then I can retry and see the new document

  @UC-CITATIONS-7
  Scenario: I retain filters per canvas
    Given a host records changes
    When the page registers its state listener
    Then each greeting restores its settings without overwriting them

  @UC-CITATIONS-8
  Scenario: I filter for uncited entries
    Given the only entry is cited
    When I choose Uncited
    Then the count falls to zero and I can clear the filter

  @UC-CITATIONS-9
  Scenario: I search from the footer
    Given the footer offers search
    When I type a missing term
    Then the count falls and Show everything restores the list

  @UC-CITATIONS-10
  Scenario: I follow the document provider
    Given a venue stores its paper in a custom folder
    When the host advertises the folder
    Then the document is found and ordinary discovery resumes when the provider leaves

  @UC-CITATIONS-11
  Scenario: I sort references by publication year
    Given the methods reference is newer than the introduction
    When I choose Newest
    Then methods comes first and all three entries remain

  @UC-CITATIONS-12
  Scenario: An agent checks citation counts and broken keys
    Given the thesis has a chapter with a missing citation
    When the agent requests the bibliography and problems
    Then both reports flag unused work and problems names the missing key

  @UC-CITATIONS-13
  Scenario: An agent locates a malformed bibliography entry
    Given a reference has an unclosed brace
    When the agent asks for problems
    Then the report identifies the bibliography and line
