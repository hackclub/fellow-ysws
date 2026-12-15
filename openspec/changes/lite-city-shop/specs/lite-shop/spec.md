# Spec Delta

## Purpose

Lets Fellows Lite participants spend paid coins on items a Lite admin puts on sale, delivered to the address held by Hack Club Auth, and lets admins manage the shelves and fulfil or refund orders.

## ADDED Requirements

### Requirement: Participants browse the shop
A signed-in participant SHALL be able to open the shop and see every item on sale with its name, picture, description, price in coins and, where stock is limited, how many are left. The shop SHALL show the participant's spendable balance. Items not on sale SHALL NOT be shown.

#### Scenario: Shop with items
- **WHEN** a participant opens the shop while three items are on sale and one is removed from sale
- **THEN** they see the three items on sale and their spendable balance

#### Scenario: Empty shop
- **WHEN** a participant opens the shop while nothing is on sale
- **THEN** they see a message that the shelves are empty

#### Scenario: Signed out
- **WHEN** a signed-out visitor opens the shop
- **THEN** they are sent to Lite sign-in and returned to the shop afterwards

### Requirement: The shop can be searched
The shop SHALL let a participant narrow the items shown by typing part of an item's name or description.

#### Scenario: Matching search
- **WHEN** a participant searches for "sticker" and one item on sale is named "Sticker pack"
- **THEN** only that item is shown

#### Scenario: No match
- **WHEN** a participant searches for text no item contains
- **THEN** a message says nothing matched and offers to clear the search

### Requirement: The spendable balance is paid coins minus spending
A participant's balance SHALL be their paid coins minus the price of every order of theirs that has not been refunded. Pending coins SHALL NOT count. Every place that shows the balance SHALL show this figure.

#### Scenario: After one purchase
- **WHEN** a participant with 100.00 paid coins and 30.00 pending coins buys an item priced 40.00
- **THEN** their balance is 60.00 everywhere it is shown

#### Scenario: After a refund
- **WHEN** that order is refunded
- **THEN** their balance is 100.00 again

### Requirement: Buying costs the item's price
A participant SHALL be able to buy one unit of an item on sale when their balance is at least its price. A successful purchase SHALL create an order and reduce the balance by the price at that moment.

#### Scenario: Enough coins
- **WHEN** a participant with 60.00 coins confirms the purchase of an item priced 40.00
- **THEN** an order is created, their balance becomes 20.00, and they see a confirmation

#### Scenario: Not enough coins
- **WHEN** a participant with 30.00 coins tries to buy an item priced 40.00
- **THEN** the purchase is refused, no order is created, and they are told how many more coins they need

#### Scenario: Pending coins don't count
- **WHEN** a participant with 10.00 paid coins and 500.00 pending coins tries to buy an item priced 40.00
- **THEN** the purchase is refused

### Requirement: A balance cannot be overspent
The sum of a participant's unrefunded orders SHALL never exceed their paid coins, however many purchases they attempt at once.

#### Scenario: Two purchases at the same moment
- **WHEN** a participant with 50.00 coins submits two purchases of a 40.00 item at the same instant
- **THEN** exactly one order is created and the other is refused for lack of coins

#### Scenario: Double click
- **WHEN** a participant submits the same confirmation twice
- **THEN** only one order is created

### Requirement: Only items that can be sold are sold
A purchase SHALL be refused when the item has been removed from sale, is out of stock, or its price has changed since the participant was shown the confirmation.

#### Scenario: Removed while confirming
- **WHEN** an admin removes an item from sale while a participant is on its confirmation page, and the participant then confirms
- **THEN** the purchase is refused and no coins are spent

#### Scenario: Price changed while confirming
- **WHEN** an admin changes an item's price from 40.00 to 60.00 while a participant is on its confirmation page, and the participant then confirms
- **THEN** the purchase is refused and the participant is shown the new price

#### Scenario: Last unit
- **WHEN** two participants confirm the purchase of an item with one unit left at the same instant
- **THEN** one order is created, the other purchase is refused as out of stock, and the item shows as sold out

### Requirement: The shipping address comes from Hack Club Auth
Every purchase SHALL require a postal address read from Hack Club Auth during that checkout. Lite SHALL NOT offer its own address form. The address SHALL be shown to the participant before they confirm.

#### Scenario: Address on file
- **WHEN** a participant with an address on Hack Club Auth starts a purchase
- **THEN** the confirmation page shows the item, the price and that address

#### Scenario: No address on file
- **WHEN** a participant with no address on Hack Club Auth starts a purchase
- **THEN** no order is created and they are told to add an address on Hack Club Auth and try again

#### Scenario: Incomplete address
- **WHEN** Hack Club Auth returns an address missing its first line, city, postal code or country
- **THEN** the purchase is refused the same way as when there is no address

#### Scenario: Address not shared
- **WHEN** the participant declines to share their address at Hack Club Auth, or Hack Club Auth cannot be reached
- **THEN** no order is created, no coins are spent, and they are returned to the item with a message

### Requirement: Each order keeps what was bought
An order SHALL record the item's name and price and the address as they were at purchase. Later edits to the item, its removal from sale, or a change of the participant's address SHALL NOT alter an existing order.

#### Scenario: Price raised later
- **WHEN** an item bought for 40.00 is later repriced to 60.00
- **THEN** the order still shows 40.00 and the participant's balance is unchanged

#### Scenario: Buyer moves
- **WHEN** a participant changes their address on Hack Club Auth after ordering
- **THEN** the existing order still shows the address it was placed with

### Requirement: Participants see their own orders
A participant SHALL be able to see each of their orders with the item, the price paid, the date, the address and whether it is waiting, fulfilled or refunded. A participant SHALL NOT be able to see another participant's orders.

#### Scenario: Order history
- **WHEN** a participant with one fulfilled and one waiting order opens their orders
- **THEN** both are listed with their status

#### Scenario: Someone else's order
- **WHEN** a participant requests an order that belongs to someone else
- **THEN** it is not found

### Requirement: Admins add and edit items
A Lite admin SHALL be able to add an item with a name, description, picture, price in coins and an optional stock count, and to edit any of those later. A name and a price above zero SHALL be required. A new item SHALL be on sale as soon as it is added.

#### Scenario: Adding an item
- **WHEN** an admin adds "Sticker pack" priced 25.00 with no stock count
- **THEN** it appears in the shop at 25.00 with unlimited stock

#### Scenario: Invalid price
- **WHEN** an admin submits an item with a price of zero, a negative price or text that isn't a number
- **THEN** it is refused with a field error and nothing is saved

#### Scenario: Non-admin
- **WHEN** a participant who is not a Lite admin requests an admin shop page or submits an item
- **THEN** the page is not found and nothing is saved

### Requirement: Admins remove items from sale
A Lite admin SHALL be able to remove an item from sale and put it back. A removed item SHALL disappear from the shop and SHALL NOT be buyable. Removing an item SHALL NOT delete it or change any order of it.

#### Scenario: Removing an item
- **WHEN** an admin removes an item that has two past orders
- **THEN** the item is no longer in the shop and both orders still show it

#### Scenario: Putting it back
- **WHEN** an admin puts a removed item back on sale
- **THEN** it appears in the shop again with its previous details

### Requirement: Admins work through orders
A Lite admin SHALL be able to list all orders, filter them by status, and open one to see the buyer's name, the item, the price paid and the shipping address. An admin SHALL be able to mark a waiting order fulfilled.

#### Scenario: Fulfilling an order
- **WHEN** an admin marks a waiting order fulfilled
- **THEN** the order shows as fulfilled to the admin and to the buyer, with who fulfilled it and when

#### Scenario: Waiting queue
- **WHEN** an admin filters orders to those waiting
- **THEN** only unfulfilled, unrefunded orders are listed, oldest first

### Requirement: Admins refund orders
A Lite admin SHALL be able to refund a waiting or fulfilled order. A refund SHALL return the price paid to the buyer's balance and, where the item has a stock count, return the unit to stock. An order SHALL be refundable at most once, and a refunded order SHALL NOT be fulfilled.

#### Scenario: Refunding a waiting order
- **WHEN** an admin refunds a waiting order that cost 40.00
- **THEN** the buyer's balance rises by 40.00 and the order shows as refunded

#### Scenario: Refunding twice
- **WHEN** an admin submits a refund for an order that is already refunded
- **THEN** it is refused and the buyer's balance is unchanged

### Requirement: Addresses are protected
An order's address SHALL be stored encrypted and SHALL be shown only to the buyer and to Lite admins. It SHALL NOT appear on any public page, in logs or in error messages.

#### Scenario: Public project page
- **WHEN** anyone views a participant's public project page
- **THEN** no order or address information is shown

#### Scenario: Database read
- **WHEN** the orders table is read directly
- **THEN** no address is readable without the application's key

### Requirement: Earnings records are not changed by spending
Buying and refunding SHALL NOT add, change or delete any record of paid days. Fellows Fund records SHALL NOT be read or written by the shop.

#### Scenario: Purchase leaves the paid record alone
- **WHEN** a participant buys an item
- **THEN** every record of their paid days is exactly as it was before
