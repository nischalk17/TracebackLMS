# SQL and Relational Databases

## Selecting and filtering rows

A SELECT statement names the columns to return, the table to read them from, and optionally a WHERE condition that keeps only the rows you want. Listing the columns you actually need is better than using SELECT star, because it transfers less data and keeps queries from breaking when someone adds a column to the table.

The WHERE clause supports comparison operators such as equals, less than and greater than, and the not-equal operator written as angle brackets. BETWEEN checks a range, IN checks membership in a list, and LIKE matches text patterns, where the percent sign stands for any number of characters and the underscore stands for exactly one. Conditions combine with AND and OR, and AND binds more tightly than OR, so mixed conditions need parentheses to say what you mean.

NULL means that a value is unknown or missing, and it behaves differently from every other value. Any comparison with NULL, including equals NULL, evaluates to unknown rather than true, so a row is never returned by a condition such as column equals NULL. To find missing values you must write IS NULL, and to exclude them you write IS NOT NULL.

ORDER BY sorts the result, ascending by default and descending when you add DESC. LIMIT restricts how many rows come back, which is useful for paging through results, and DISTINCT removes duplicate rows from the output. Without an ORDER BY clause, the database makes no promise about the order of the rows it returns.

## Joins

A join combines rows from two tables based on a condition that relates them, usually a foreign key in one table that points to the primary key of another. The condition is written in an ON clause, for example matching orders.customer_id to customers.id. Giving tables short aliases keeps the query readable when the same column name appears in both.

An INNER JOIN returns only the rows that have a match in both tables, so a customer with no orders does not appear in the result. A LEFT JOIN returns every row from the left table and fills the columns from the right table with NULL when no match exists, which is the way to list customers together with their orders while still keeping customers who have none.

A RIGHT JOIN is the mirror image of a LEFT JOIN and keeps every row of the right table, and a FULL OUTER JOIN keeps every row from both tables, filling in NULL on whichever side has no match. A CROSS JOIN pairs every row of one table with every row of the other and produces the cartesian product, so joining two tables of a thousand rows each yields a million rows.

Forgetting the ON condition, or writing one that does not relate the tables, silently produces that cartesian product and can make a query appear to hang. A self join joins a table to itself, using two aliases, and is how you relate rows within one table, for example an employee to the employee who manages them.

## Grouping and aggregates

Aggregate functions collapse many rows into one value. COUNT returns the number of rows, SUM adds numbers, AVG computes the mean, and MIN and MAX return the smallest and largest value. COUNT star counts every row, while COUNT of a specific column counts only the rows where that column is not NULL, and the other aggregates ignore NULL values as well.

GROUP BY splits the rows into groups that share the same values in the listed columns and applies the aggregate functions to each group separately, so grouping orders by customer and summing the amounts gives one total per customer. Every column in the SELECT list that is not inside an aggregate function must appear in the GROUP BY clause, otherwise the database cannot know which value to show for the group.

WHERE and HAVING both filter, but at different moments. WHERE filters individual rows before any grouping happens, so it cannot refer to an aggregate. HAVING filters whole groups after the aggregates have been computed, which makes it the right place for a condition such as keeping only customers whose total is above one thousand.

The logical order in which a query is evaluated explains these rules: FROM and JOIN first, then WHERE, then GROUP BY, then HAVING, then SELECT, and finally ORDER BY and LIMIT. This is also why a column alias defined in the SELECT list cannot be used in the WHERE clause, because the alias does not exist yet when WHERE runs.

## Indexes

An index is a separate data structure, most often a B-tree, that lets the database find rows by the value of a column without reading the whole table. Without an index on the searched column the database performs a sequential scan, checking every row, which takes time proportional to the table size. With an index, finding a row takes time proportional to the logarithm of the table size.

Indexes are not free. Each index takes extra disk space, and every INSERT, UPDATE or DELETE must also update every index on the table, so a table with many indexes writes more slowly. Adding indexes therefore makes reads faster and writes slower, and you should create them for columns that appear often in WHERE conditions, join conditions and ORDER BY clauses, not for every column.

A primary key is indexed automatically, and a composite index covers several columns in a fixed order. A composite index on last name and first name can serve a search on last name alone, or on both columns, but not a search on first name alone, which is known as the leftmost prefix rule. An index on a column with very few distinct values, such as a true or false flag, rarely helps because it does not narrow the search much.

Wrapping an indexed column in a function, for example filtering on LOWER of an email column, usually prevents the database from using the plain index on that column. The EXPLAIN command shows the plan the database chose, including whether it uses an index scan or a sequential scan, and it is the way to check that an index is actually being used.

## Transactions and ACID

A transaction groups several statements so that they either all take effect or none do. You start one with BEGIN, make it permanent with COMMIT, and undo everything with ROLLBACK. The classic example is a bank transfer, which subtracts money from one account and adds it to another, where a failure between the two steps must never leave the money missing.

The ACID properties describe what a reliable transaction system guarantees. Atomicity means all steps of a transaction happen or none do. Consistency means a transaction moves the database from one valid state to another and never violates constraints. Isolation means concurrent transactions do not see each other's unfinished work. Durability means that once a transaction is committed, its changes survive a crash.

Isolation is configurable through isolation levels, which trade safety against speed. Read committed prevents dirty reads, where a transaction sees data another transaction has not yet committed. Repeatable read also prevents non-repeatable reads, where the same row read twice in one transaction returns different values. Serializable is the strictest level and also prevents phantom reads, where a repeated query returns new rows that another transaction inserted.

Databases implement durability with a write-ahead log: changes are first appended to a log on disk and only later written to the data files, so after a crash the database replays the log to recover committed work. When two transactions each wait for a lock the other holds, the result is a deadlock, and the database resolves it by aborting one of them.

## Normalization

Normalization is the process of organizing tables so that each fact is stored in exactly one place. A table that repeats the same customer address on every order row wastes space and invites update anomalies, where changing the address in one row leaves the others stale, insertion anomalies, where you cannot record a customer without an order, and deletion anomalies, where deleting the last order erases the customer.

First normal form requires that every column holds a single atomic value and that there are no repeating groups, so a column that stores a comma-separated list of phone numbers violates it. Second normal form applies to tables with a composite primary key and requires that every non-key column depends on the whole key, not on just a part of it.

Third normal form additionally requires that non-key columns depend only on the key and not on another non-key column. If a table stores a zip code and a city, and the city is determined by the zip code, then the city depends on a non-key column, which is a transitive dependency, and the fix is to move zip codes and cities into their own table linked by a foreign key.

Normalization has a cost, because answering a question may then need several joins. Teams sometimes denormalize on purpose, copying data into a table so that a frequent read becomes a single lookup, and accept the burden of keeping the copies in sync. Normalizing first and denormalizing only where measurements show a need is the usual advice.
