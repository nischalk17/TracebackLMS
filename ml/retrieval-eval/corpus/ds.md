# Data Structures Essentials

## Arrays and linked lists

An array stores its elements in one contiguous block of memory, so the address of element i can be computed directly from the address of the first element and the index i. That makes reading or writing any element by index a constant-time operation, written O(1). The price is that the size is fixed when the array is created in many languages, and inserting or deleting in the middle forces every later element to shift by one position, which costs O(n).

A singly linked list stores each element in a separate node that holds a value and a pointer to the next node. Because the nodes are not contiguous, the list can grow one node at a time without copying anything, and inserting or deleting right after a node you already hold takes O(1) time. Finding the k-th element is slow, however, because you must start at the head and follow k pointers, which is O(n).

Linked lists spend extra memory on pointers, and following pointers across scattered memory is unfriendly to the processor cache. Arrays benefit from cache locality: neighbouring elements are loaded together, so scanning an array is usually much faster in practice than scanning a linked list of the same length. A doubly linked list adds a pointer to the previous node, which makes removing a known node O(1) and allows traversal in both directions, at the cost of one more pointer per node.

Dynamic arrays, such as Python's list or Java's ArrayList, hide the fixed-size limitation. When the array is full, they allocate a larger block, usually twice the size, and copy the elements over. A single append can therefore cost O(n), but because the expensive copy happens rarely, the average cost per append across many appends is O(1), a result called amortized constant time.

## Stacks and queues

A stack is a collection where the last element added is the first one removed, an order known as last in, first out or LIFO. It supports push to add an item on top, pop to remove the top item, and peek to look at the top item without removing it. All three operations take O(1) time when the stack is built on an array or a linked list.

Stacks appear wherever work must be undone in reverse order. The call stack of a running program records which function to return to, an editor's undo history is a stack of changes, and a compiler uses a stack to check that every opening parenthesis has a matching closing one. Depth-first search, covered in the graphs lesson, can be written with an explicit stack instead of recursion.

A queue is the opposite: the first element added is the first one removed, called first in, first out or FIFO. It supports enqueue at the back and dequeue at the front. Queues model waiting lines, such as tasks waiting for a worker, requests waiting to be served, or documents waiting for a printer, and breadth-first search uses a queue to visit nodes level by level.

A naive queue built on a plain array makes dequeue cost O(n), because removing the first element shifts all the others. Real implementations avoid this with a circular buffer, which reuses the freed slots at the front, or with a linked list that keeps pointers to both the head and the tail. A deque, short for double-ended queue, allows adding and removing at both ends in O(1) time and can serve as either a stack or a queue.

## Hash tables

A hash table maps keys to values. It passes the key through a hash function that produces an integer, then takes that integer modulo the number of buckets to choose an index in an underlying array. With a good hash function, looking up, inserting and deleting a key take O(1) time on average, which is why hash tables back Python dictionaries, JavaScript Maps and most caches.

Two different keys can land in the same bucket, which is called a collision. Chaining handles collisions by keeping a small list of entries in each bucket, so a lookup hashes to the bucket and then scans that short list. Open addressing instead stores every entry in the array itself and, when the slot is taken, probes other slots, for example the next free one in linear probing.

The load factor is the number of stored entries divided by the number of buckets. As it grows, collisions become more frequent and operations slow down, so implementations resize when the load factor passes a threshold such as 0.75. Resizing allocates a larger array and rehashes every key, an O(n) operation that happens rarely enough to keep the amortized cost of insertion at O(1).

In the worst case, when every key collides into one bucket, a lookup degrades to O(n). A good hash function spreads keys uniformly across the buckets, and the keys themselves must be hashable, which in practice means immutable, because a key whose contents change would no longer be found in the bucket where it was stored. Hash tables do not keep keys in any sorted order.

## Binary search trees

A binary search tree, or BST, is a tree in which every node has at most two children and obeys one ordering rule: all keys in the left subtree are smaller than the node's key, and all keys in the right subtree are larger. To search, start at the root and go left or right depending on the comparison, discarding half of the remaining tree when it is balanced.

Search, insertion and deletion all cost O(h), where h is the height of the tree. In a balanced tree the height is about log base 2 of n, so these operations take O(log n). Inserting keys that arrive already sorted, however, produces a degenerate tree that is a single long chain, and the height grows to n, so every operation degrades to O(n), the same as a linked list.

Self-balancing trees such as AVL trees and red-black trees prevent this by rearranging nodes with rotations after insertions and deletions, so the height always stays O(log n). A rotation changes the shape of a small part of the tree while keeping the ordering rule intact. Most standard libraries implement their ordered maps and sets with a red-black tree.

An in-order traversal of a BST, which visits the left subtree, then the node, then the right subtree, produces the keys in sorted order. Deleting a node depends on how many children it has. A leaf is simply removed, a node with one child is replaced by that child, and a node with two children is replaced by its in-order successor, the smallest key in its right subtree.

## Heaps and priority queues

A priority queue is an abstract data type where each item has a priority and the item with the highest priority is removed first, regardless of the order in which items arrived. The most common implementation is a binary heap, which is a complete binary tree, meaning every level is full except possibly the last, which fills from the left.

A min-heap obeys the heap property that every parent is smaller than or equal to its children, so the smallest item is always at the root. Because the tree is complete, it is stored compactly in an array with no pointers. With zero-based indexing, the children of the node at index i sit at indices 2i + 1 and 2i + 2, and its parent sits at index (i - 1) divided by 2, rounded down.

Inserting an item places it at the end of the array and then sifts it up, swapping it with its parent while it is smaller than the parent, which takes O(log n) time. Extracting the minimum swaps the root with the last item, removes the last position, and sifts the new root down, also O(log n). Reading the minimum without removing it is O(1), and building a heap from n items can be done in O(n) time.

Heaps power heapsort, which runs in O(n log n) time, and they are the structure behind Dijkstra's shortest path algorithm and behind finding the k largest items in a stream. A heap is not suitable for searching for an arbitrary value, which takes O(n), and it does not keep its items in fully sorted order, only the parent-child relationship.

## Graphs and traversal

A graph consists of vertices, also called nodes, and edges that connect pairs of vertices. Edges can be directed, going one way only, or undirected, and they can carry weights such as distances or costs. Graphs model road maps, social networks, web links and dependencies between tasks.

There are two standard ways to store a graph. An adjacency list keeps, for each vertex, a list of its neighbours and uses O(V + E) space, which suits sparse graphs where most possible edges are missing. An adjacency matrix is a V by V table that records whether each pair is connected, uses O(V squared) space, and answers the question of whether a particular edge exists in O(1) time.

Breadth-first search, or BFS, explores a graph level by level using a queue: it visits all neighbours of the start vertex, then all of their unvisited neighbours, and so on. In an unweighted graph, BFS finds the path with the fewest edges from the start to every other reachable vertex. It runs in O(V + E) time.

Depth-first search, or DFS, follows one path as far as it can before backtracking, using recursion or an explicit stack. It is the basis for detecting cycles, finding connected components and producing a topological order of tasks that depend on one another, and it also runs in O(V + E) time. Both searches keep a set of visited vertices, because without one they would loop forever on a graph that contains a cycle.
